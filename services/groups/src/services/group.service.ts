import { AppError, BusinessRuleError, NotFoundError } from '@ft/platform';
import { can, rankMatches, type GroupStatus } from '@ft/domain';
import type { CreateGroupInput, GroupDto, GroupMembersDto, SearchGroupsQuery } from '@ft/contracts';
import type { GroupRow } from '../db/schema';
import type { Repositories } from '../repositories/types';
import type { Actor, ServiceContext } from './context';
import { addDays, assertTravelDatesAllowed, computeBookingDeadline, istToday } from './dates';
import { activeQuotesFor, coTravellerName, defaultTitle, routeCode, toGroupDto } from './mappers';
import { lockActor } from './actor-lock';
import { assertCanTakeAnotherGroup, assertPhoneVerified, assertSeatsAllowed } from './limits';
import { applyHeadcountRule } from './workflow';

export const CREATOR_FARE_BASIS = 'Reported by the group creator when creating the group';

const freeSeats = (grp: GroupRow) => grp.targetSize - grp.seatsTaken;

export class GroupService {
  constructor(private readonly ctx: ServiceContext) {}

  private get now(): Date {
    return this.ctx.clock();
  }

  /** Open groups on the route around the date, ranked by the domain matching rules. */
  private async openMatches(
    r: Repositories,
    c: {
      originCode: string;
      destinationCode: string;
      travelDate: string;
      returnDate: string | null;
      toleranceDays: number;
      seats: number;
      includeOtherTripTypes?: boolean;
    },
  ): Promise<GroupRow[]> {
    const candidates = await r.groups.findOpenInWindow({
      originCode: c.originCode,
      destinationCode: c.destinationCode,
      fromDate: addDays(c.travelDate, -c.toleranceDays),
      toDate: addDays(c.travelDate, c.toleranceDays),
      now: this.now,
    });
    return rankMatches(candidates, {
      originCode: c.originCode,
      destinationCode: c.destinationCode,
      travelDate: c.travelDate,
      returnDate: c.returnDate,
      toleranceDays: c.toleranceDays,
      includeOtherTripTypes: c.includeOtherTripTypes ?? false,
    }).filter((grp) => freeSeats(grp) >= c.seats);
  }

  private async membershipsFor(viewer: Actor | undefined) {
    if (!viewer) return undefined;
    const mine = await this.ctx.uow.read.members.listActiveForUser(viewer.userId);
    const byGroup = new Map(mine.map((mm) => [mm.groupId, mm]));
    return (grp: GroupRow) => byGroup.get(grp.id) ?? null;
  }

  /** List DTOs carry the active quote, so fareEstimate matches the detail endpoint. */
  private async listDtos(groups: GroupRow[], viewer: Actor | undefined): Promise<GroupDto[]> {
    const membership = await this.membershipsFor(viewer);
    const quoteOf = await activeQuotesFor(this.ctx.uow.read, groups);
    return groups.map((grp) =>
      toGroupDto(grp, this.ctx.rules, {
        activeQuote: quoteOf(grp),
        ...(membership ? { membership: membership(grp) } : {}),
      }),
    );
  }

  /** toleranceDays undefined → the configured MATCH_TOLERANCE_DAYS. */
  async search(query: SearchGroupsQuery, viewer: Actor | undefined): Promise<GroupDto[]> {
    const matches = await this.openMatches(this.ctx.uow.read, {
      originCode: query.from,
      destinationCode: query.to,
      travelDate: query.date,
      returnDate: query.returnDate ?? null,
      toleranceDays: query.toleranceDays ?? this.ctx.rules.matchToleranceDays,
      seats: query.seats ?? 1,
      // Search shows return-trip groups to one-way travellers too (and the reverse); the
      // duplicate check at creation stays strict.
      includeOtherTripTypes: true,
    });
    return this.listDtos(matches, viewer);
  }

  async featured(limit: number, viewer?: Actor): Promise<GroupDto[]> {
    return this.listDtos(await this.ctx.uow.read.groups.featured(limit, this.now), viewer);
  }

  async getGroup(id: string, viewer: Actor | undefined): Promise<GroupDto> {
    const r = this.ctx.uow.read;
    const grp = await r.groups.findById(id);
    if (!grp) throw new NotFoundError('Group not found');
    const activeQuote = (await r.quotes.findActive(id)) ?? null;
    const membership = viewer
      ? ((await r.members.findActive(id, viewer.userId)) ?? null)
      : undefined;
    return toGroupDto(grp, this.ctx.rules, { membership, activeQuote });
  }

  /** Co-travellers (and admins) see opted-in first names; everyone else only the count. */
  async members(id: string, viewer: Actor | undefined): Promise<GroupMembersDto> {
    const r = this.ctx.uow.read;
    const grp = await r.groups.findById(id);
    if (!grp) throw new NotFoundError('Group not found');
    const active = await r.members.listActive(id);
    const canSee =
      viewer !== undefined &&
      (can(viewer.role, 'passengers:view') || active.some((mm) => mm.userId === viewer.userId));
    if (!canSee) return { count: active.length };
    return {
      count: active.length,
      members: active.map((mm) => ({
        displayName: coTravellerName(mm),
        seats: mm.seats,
        joinedAt: mm.joinedAt.toISOString(),
      })),
    };
  }

  async createGroup(input: CreateGroupInput, actor: Actor): Promise<GroupDto> {
    const now = this.now;
    const { rules } = this.ctx;
    assertPhoneVerified(actor, rules);
    assertTravelDatesAllowed({
      travelDate: input.travelDate,
      returnDate: input.returnDate,
      now,
      horizonDays: rules.maxBookingHorizonDays,
    });
    if (input.seats > rules.defaultTargetSize) {
      throw new BusinessRuleError(
        'GROUP_FULL',
        `A group holds at most ${rules.defaultTargetSize} seats`,
      );
    }
    assertSeatsAllowed(input.seats, rules.defaultTargetSize, rules);
    const bookingDeadline = computeBookingDeadline({
      travelDate: input.travelDate,
      daysBefore: rules.bookingDeadlineDaysBefore,
      now,
    });

    return this.ctx.uow.transaction(async (r) => {
      // Lock order: user (advisory), then route (advisory), then group.
      await lockActor(r, actor.userId);
      await assertCanTakeAnotherGroup(r, actor.userId, rules);
      // Two travellers creating the same trip at once must still converge on one group.
      await r.groups.lockRouteForCreation(
        `${input.originCode}:${input.destinationCode}:${input.travelDate}:${input.returnDate ?? ''}`,
      );
      const existing = (
        await this.openMatches(r, {
          originCode: input.originCode,
          destinationCode: input.destinationCode,
          travelDate: input.travelDate,
          returnDate: input.returnDate,
          toleranceDays: 0,
          seats: input.seats,
        })
      ).filter((grp) => !grp.isDemo);
      if (existing.length > 0) {
        throw new AppError(
          409,
          'CONFLICT',
          'A group for this route and dates already exists. Join it instead of creating a new one.',
          'MATCHING_GROUP_EXISTS',
          { groupIds: existing.map((grp) => grp.id) },
        );
      }

      const fare = input.referenceIndividualFare;
      let grp = await r.groups.insert({
        title: input.title ?? defaultTitle(input.originCode, input.destinationCode),
        originCode: input.originCode,
        destinationCode: input.destinationCode,
        travelDate: input.travelDate,
        returnDate: input.returnDate,
        preferredAirline: input.preferredAirline,
        minGroupSize: rules.defaultMinGroupSize,
        targetSize: rules.defaultTargetSize,
        seatsTaken: input.seats,
        memberCount: 1,
        estimatedIndividualFare: fare,
        individualFareBasis: fare != null ? CREATOR_FARE_BASIS : null,
        individualFareObservedAt: fare != null ? istToday(now) : null,
        targetGroupFare: null,
        bookingDeadline,
        status: 'GATHERING' satisfies GroupStatus,
        createdBy: actor.userId,
        createdAt: now,
      });
      const member = await r.members.insert({
        groupId: grp.id,
        userId: actor.userId,
        displayName: actor.name,
        seats: input.seats,
        shareNameWithGroup: input.shareNameWithGroup,
        contactPhone: input.contactPhone,
        maxAcceptableFare: input.maxAcceptableFare,
        joinedAt: now,
      });
      await r.history.insert({
        groupId: grp.id,
        fromStatus: null,
        toStatus: grp.status,
        note: 'Group created',
        changedBy: actor.userId,
        changedAt: now,
      });
      const route = routeCode(grp);
      await r.events.publish('group.created', {
        groupId: grp.id,
        route,
        recipientUserIds: [actor.userId],
        createdBy: actor.userId,
        travelDate: grp.travelDate,
      });
      await r.events.publish('group.member_joined', {
        groupId: grp.id,
        route,
        recipientUserIds: [actor.userId],
        userId: actor.userId,
        seats: input.seats,
        seatsTaken: grp.seatsTaken,
        targetSize: grp.targetSize,
      });
      grp = await applyHeadcountRule(r, grp, { changedBy: null, now });
      return toGroupDto(grp, rules, { membership: member, activeQuote: null });
    });
  }

  /** The caller's active memberships with their own fare breakdown. */
  async myGroups(actor: Actor): Promise<GroupDto[]> {
    const r = this.ctx.uow.read;
    const memberships = await r.members.listActiveForUser(actor.userId);
    const ids = memberships.map((mm) => mm.groupId);
    const groups = await r.groups.findByIds(ids);
    const quoteOf = await activeQuotesFor(r, groups);
    const groupById = new Map(groups.map((grp) => [grp.id, grp]));
    return memberships.flatMap((mm) => {
      const grp = groupById.get(mm.groupId);
      if (!grp) return [];
      return [
        toGroupDto(grp, this.ctx.rules, {
          membership: mm,
          activeQuote: quoteOf(grp),
        }),
      ];
    });
  }
}
