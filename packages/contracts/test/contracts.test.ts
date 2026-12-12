import { describe, expect, it } from 'vitest';
import {
  RegisterInput,
  LoginInput,
  CreateGroupInput,
  SearchGroupsQuery,
  JoinGroupInput,
  CreateQuoteInput,
  DomainEvent,
  UpdateStatusInput,
  ConsentPurpose,
  ConsentDto,
  EraseAccountInput,
  EVENT_TYPES,
  DEFAULT_EVENT_SOURCES,
  AdminUserListQuery,
  AdminUserListResponse,
  AdminUserStats,
  PhoneVerificationRequest,
  PhoneVerificationConfirm,
  PhoneVerificationChallengeDto,
  maskIndianMobile,
  UserDto,
} from '../src/index';

describe('RegisterInput', () => {
  const valid = {
    name: 'Asha Rawat',
    email: ' Asha@Example.com ',
    password: 'long-enough-pass',
    phone: '9876543210',
    acceptTerms: true,
  };
  it('normalises email and phone', () => {
    const r = RegisterInput.parse(valid);
    expect(r.email).toBe('asha@example.com');
    expect(r.phone).toBe('+919876543210');
  });
  it('rejects short passwords and invalid Indian mobiles', () => {
    expect(RegisterInput.safeParse({ ...valid, password: 'short' }).success).toBe(false);
    expect(RegisterInput.safeParse({ ...valid, phone: '12345' }).success).toBe(false);
    expect(RegisterInput.safeParse({ ...valid, phone: '5876543210' }).success).toBe(false);
  });
  it('requires at least 15 characters (NIST SP 800-63B-4, password as the only factor)', () => {
    const r14 = RegisterInput.safeParse({ ...valid, password: 'a'.repeat(14) });
    expect(r14.success).toBe(false);
    expect(r14.error?.issues[0]?.message).toBe('Use at least 15 characters');
    expect(RegisterInput.safeParse({ ...valid, password: 'a'.repeat(15) }).success).toBe(true);
    expect(RegisterInput.safeParse({ ...valid, password: 'a'.repeat(128) }).success).toBe(true);
  });
  it('imposes no composition rules (lowercase letters and spaces only is fine)', () => {
    const r = RegisterInput.safeParse({ ...valid, password: 'correct horse battery' });
    expect(r.success).toBe(true);
  });
  it('rejects passwords longer than 128 characters (hashing DoS guard)', () => {
    expect(RegisterInput.safeParse({ ...valid, password: 'a'.repeat(129) }).success).toBe(false);
  });
  it('requires acceptTerms to be literally true (DPDP consent)', () => {
    const { acceptTerms: _omit, ...withoutTerms } = valid;
    expect(RegisterInput.safeParse(withoutTerms).success).toBe(false);
    expect(RegisterInput.safeParse({ ...valid, acceptTerms: false }).success).toBe(false);
    expect(RegisterInput.safeParse({ ...valid, acceptTerms: 'true' }).success).toBe(false);
  });
  it('rejects names with markup', () => {
    expect(RegisterInput.safeParse({ ...valid, name: '<script>x</script>' }).success).toBe(false);
  });
});

describe('LoginInput', () => {
  it('requires email and password', () => {
    expect(LoginInput.safeParse({ email: 'a@b.co' }).success).toBe(false);
  });
});

describe('CreateGroupInput', () => {
  const valid = {
    originCode: 'BLR',
    destinationCode: 'DEL',
    travelDate: '2027-10-27',
    seats: 2,
    maxAcceptableFare: 1_500_000,
    contactPhone: '+919876543210',
  };
  it('accepts a minimal valid group and resolves city names to codes', () => {
    const r = CreateGroupInput.parse({
      ...valid,
      originCode: 'bangalore',
      destinationCode: 'New Delhi',
    });
    expect(r.originCode).toBe('BLR');
    expect(r.destinationCode).toBe('DEL');
    expect(r.returnDate).toBeNull();
  });
  it('rejects same origin and destination', () => {
    expect(CreateGroupInput.safeParse({ ...valid, destinationCode: 'BLR' }).success).toBe(false);
  });
  it('rejects return before departure', () => {
    expect(CreateGroupInput.safeParse({ ...valid, returnDate: '2027-10-20' }).success).toBe(false);
  });
  it('rejects unknown cities and malformed dates', () => {
    expect(CreateGroupInput.safeParse({ ...valid, originCode: 'XXX' }).success).toBe(false);
    expect(CreateGroupInput.safeParse({ ...valid, travelDate: '27/10/2027' }).success).toBe(false);
    expect(CreateGroupInput.safeParse({ ...valid, travelDate: '2027-02-30' }).success).toBe(false);
  });
  it('requires integer paise amounts', () => {
    expect(CreateGroupInput.safeParse({ ...valid, maxAcceptableFare: 12.5 }).success).toBe(false);
  });
});

describe('SearchGroupsQuery', () => {
  it('coerces query-string values and leaves an omitted tolerance undefined (server default applies)', () => {
    const q = SearchGroupsQuery.parse({ from: 'BLR', to: 'DEL', date: '2027-10-27', seats: '2' });
    expect(q.seats).toBe(2);
    expect(q.toleranceDays).toBeUndefined();
    expect(
      SearchGroupsQuery.parse({ from: 'BLR', to: 'DEL', date: '2027-10-27', toleranceDays: '0' })
        .toleranceDays,
    ).toBe(0);
  });
  it('caps tolerance at 3 days', () => {
    expect(
      SearchGroupsQuery.safeParse({
        from: 'BLR',
        to: 'DEL',
        date: '2027-10-27',
        toleranceDays: '9',
      }).success,
    ).toBe(false);
  });
});

describe('JoinGroupInput', () => {
  it('defaults to not sharing the name with co-travellers (privacy by default)', () => {
    expect(JoinGroupInput.parse({ seats: 1 }).shareNameWithGroup).toBe(false);
  });
});

describe('CreateQuoteInput', () => {
  it('requires airline, fare and validity', () => {
    expect(
      CreateQuoteInput.safeParse({
        airline: 'Example Air',
        farePerSeat: 1_200_000,
        validUntil: '2027-10-01T00:00:00.000Z',
      }).success,
    ).toBe(true);
    expect(CreateQuoteInput.safeParse({ airline: '', farePerSeat: 1 }).success).toBe(false);
  });
});

describe('UpdateStatusInput', () => {
  it('only accepts known statuses', () => {
    expect(UpdateStatusInput.safeParse({ status: 'FLYING' }).success).toBe(false);
    expect(UpdateStatusInput.safeParse({ status: 'REQUESTING_QUOTES' }).success).toBe(true);
  });
});

describe('DomainEvent', () => {
  it('parses a typed event envelope', () => {
    const e = DomainEvent.parse({
      id: '7f1c0e1e-2b8a-4c55-9d61-3f0d3b8f2a10',
      type: 'group.member_joined',
      occurredAt: '2026-12-12T10:00:00.000Z',
      source: 'groups',
      payload: {
        groupId: 'g1',
        userId: 'u1',
        seats: 2,
        seatsTaken: 12,
        targetSize: 40,
        route: 'BLR → DEL',
        recipientUserIds: ['u1'],
      },
    });
    expect(e.type).toBe('group.member_joined');
  });
  it('rejects unknown event types', () => {
    expect(
      DomainEvent.safeParse({
        id: '7f1c0e1e-2b8a-4c55-9d61-3f0d3b8f2a10',
        type: 'x',
        occurredAt: '2026-12-12T10:00:00.000Z',
        source: 'g',
        payload: {},
      }).success,
    ).toBe(false);
  });
});

describe('consents and erasure contracts', () => {
  it('knows the two consent purposes', () => {
    expect(ConsentPurpose.options).toEqual(['account', 'group-booking-data-sharing']);
    expect(ConsentPurpose.safeParse('marketing').success).toBe(false);
  });
  it('describes a consent record', () => {
    const c = ConsentDto.parse({
      id: 'c1',
      purpose: 'account',
      policyVersion: '2026-12-12',
      grantedAt: '2026-12-12T10:00:00.000Z',
      withdrawnAt: null,
    });
    expect(c.purpose).toBe('account');
  });
  it('requires the current password to erase an account', () => {
    expect(EraseAccountInput.safeParse({}).success).toBe(false);
    expect(EraseAccountInput.safeParse({ password: '' }).success).toBe(false);
    expect(EraseAccountInput.safeParse({ password: 'x'.repeat(129) }).success).toBe(false);
    expect(EraseAccountInput.safeParse({ password: 'anything' }).success).toBe(true);
  });
  it('defines a user.erased event with no recipients', () => {
    expect(EVENT_TYPES).toContain('user.erased');
    const e = DomainEvent.parse({
      id: '7f1c0e1e-2b8a-4c55-9d61-3f0d3b8f2a10',
      type: 'user.erased',
      occurredAt: '2026-12-12T10:00:00.000Z',
      source: 'identity',
      payload: { userId: 'u1', recipientUserIds: [] },
    });
    expect(e.type).toBe('user.erased');
  });
});

describe('consent change events (F8d)', () => {
  const env = (type: string, payload: unknown) => ({
    id: '7f1c0e1e-2b8a-4c55-9d61-3f0d3b8f2a10',
    type,
    occurredAt: '2026-12-12T10:00:00.000Z',
    source: 'identity',
    payload,
  });
  it.each(['user.consent_withdrawn', 'user.consent_granted'])('defines %s', (type) => {
    expect(EVENT_TYPES).toContain(type);
    const ok = { userId: 'u1', purpose: 'group-booking-data-sharing', version: 2 };
    expect(DomainEvent.parse(env(type, ok)).type).toBe(type);
    expect(DomainEvent.safeParse(env(type, { ...ok, purpose: 'marketing' })).success).toBe(false);
    expect(DomainEvent.safeParse(env(type, { ...ok, version: 0 })).success).toBe(false);
    expect(DomainEvent.safeParse(env(type, { ...ok, version: 1.5 })).success).toBe(false);
  });
});

describe('admin user directory contracts', () => {
  it('defaults and bounds the page size', () => {
    expect(AdminUserListQuery.parse({})).toEqual({ limit: 20 });
    expect(AdminUserListQuery.parse({ limit: '5', cursor: 'abc' })).toEqual({
      limit: 5,
      cursor: 'abc',
    });
    expect(AdminUserListQuery.safeParse({ limit: '0' }).success).toBe(false);
    expect(AdminUserListQuery.safeParse({ limit: '101' }).success).toBe(false);
    expect(AdminUserListQuery.safeParse({ cursor: 'x'.repeat(201) }).success).toBe(false);
  });
  it('describes a page of users and the stats', () => {
    expect(AdminUserListResponse.parse({ items: [], nextCursor: null })).toEqual({
      items: [],
      nextCursor: null,
    });
    expect(AdminUserStats.parse({ totalUsers: 3, newUsersLast7Days: 1, admins: 1 }).admins).toBe(1);
  });
});

describe('DEFAULT_EVENT_SOURCES', () => {
  it('names exactly one producer for every event type: user.* identity, group.* groups', () => {
    for (const type of EVENT_TYPES) {
      expect(DEFAULT_EVENT_SOURCES[type], type).toEqual([
        type.startsWith('user.') ? 'identity' : 'groups',
      ]);
    }
  });
});

describe('phone verification contracts (F6)', () => {
  it('accepts an Indian mobile number with or without +91/0 and normalises it to +91XXXXXXXXXX', () => {
    for (const phone of ['9876543210', '+91 98765 43210', '09876543210', '91-9876543210']) {
      expect(PhoneVerificationRequest.parse({ phone }).phone).toBe('+919876543210');
    }
  });

  it.each([
    '5876543210', // must start with 6-9
    '987654321', // 9 digits
    '98765432101', // 11 digits
    '+1 9876543210', // other country code: no international SMS (toll fraud)
    '+44 7911123456',
    '98765abcde',
    '',
  ])('refuses %j', (phone) => {
    expect(PhoneVerificationRequest.safeParse({ phone }).success).toBe(false);
  });

  it('accepts exactly six digits as the code (spaces trimmed) and nothing else', () => {
    expect(PhoneVerificationConfirm.parse({ code: ' 012345 ' }).code).toBe('012345');
    for (const code of ['12345', '1234567', '12a456', '١٢٣٤٥٦', '']) {
      expect(PhoneVerificationConfirm.safeParse({ code }).success).toBe(false);
    }
  });

  it('describes a pending challenge with the masked number only', () => {
    const dto = {
      maskedPhone: '+91 98xxxxxx10',
      expiresAt: '2026-12-12T10:10:00.000Z',
      resendAvailableAt: '2026-12-12T10:01:00.000Z',
    };
    expect(PhoneVerificationChallengeDto.parse(dto)).toEqual(dto);
    expect(maskIndianMobile('+919876543210')).toBe('+91 98xxxxxx10');
  });

  it('UserDto carries phoneVerifiedAt', () => {
    expect(UserDto.shape.phoneVerifiedAt).toBeDefined();
  });
});
