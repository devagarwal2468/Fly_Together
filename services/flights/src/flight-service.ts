import type {
  AirportDto,
  CalendarQuery,
  CalendarResponse,
  ExploreDestinationDto,
  ExploreQuery,
  ExploreResponse,
  FlightSearchQuery,
  FlightSearchResponse,
  ItineraryDto,
  PlaceDto,
} from '@ft/contracts';
import {
  AirportIndex,
  METROS,
  addDays,
  clockOf,
  distanceKm,
  isoWeekday,
  plausibleMinBlock,
  runsOn,
  searchItineraries,
  sortItineraries,
  type Airport,
  type Itinerary,
  type Schedule,
} from '@ft/flights';
import { NotFoundError, ValidationError } from '@ft/platform';

/** An already-fetched price for a route and date, or null. */
export type PriceLookup = (
  from: readonly string[],
  to: readonly string[],
  date: string,
) => { lowest: number; level: string | null; retrievedAt: string } | null;

/** How many airports a state or country suggestion lists. */
const AREA_PREVIEW = 6;

/**
 * Cities abroad shown under "Anywhere": the busiest international destinations from India. They
 * have no schedule data here; prices appear once someone has searched them.
 */
const POPULAR_ABROAD = [
  'DXB',
  'SIN',
  'BKK',
  'KTM',
  'LHR',
  'CMB',
  'MLE',
  'KUL',
  'DPS',
  'AUH',
  'DOH',
  'JFK',
];

export interface FlightServiceDeps {
  airports: readonly Airport[];
  schedule: Schedule;
  /** Results remembered in memory; 0 turns the cache off. */
  cacheSize?: number;
}

const toAirportDto = (a: Airport): AirportDto => ({
  code: a.code,
  name: a.name,
  city: a.city,
  country: a.country,
  countryName: a.countryName,
  ...(a.metro ? { metro: a.metro } : {}),
});

/** Small LRU on a Map (insertion order = recency). */
class Lru<V> {
  private readonly map = new Map<string, V>();
  constructor(private readonly max: number) {}
  get(key: string): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: V): void {
    if (this.max <= 0) return;
    this.map.delete(key);
    this.map.set(key, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
}

export class FlightService {
  private readonly index: AirportIndex;
  private readonly schedule: Schedule;
  private readonly cache: Lru<FlightSearchResponse>;
  private readonly exploreCache = new Lru<Omit<ExploreDestinationDto, 'price'>[]>(200);

  constructor(deps: FlightServiceDeps) {
    this.index = new AirportIndex(deps.airports);
    this.schedule = deps.schedule;
    this.cache = new Lru(deps.cacheSize ?? 2000);
  }

  get source() {
    return this.schedule.source;
  }

  get airportCount(): number {
    return this.index.airports.length;
  }

  places(q: string, limit: number): PlaceDto[] {
    return this.index.search(q, limit).map((m): PlaceDto => {
      if (m.kind === 'airport') return { kind: 'airport', airport: toAirportDto(m.airport) };
      const airports = m.codes
        .map((c) => this.index.get(c))
        .filter((a): a is Airport => a !== undefined)
        .map(toAirportDto);
      if (m.kind === 'metro') {
        return { kind: 'metro', key: m.key, name: m.name, country: m.country, airports };
      }
      const top = airports.slice(0, AREA_PREVIEW);
      return m.kind === 'region'
        ? {
            kind: 'region',
            code: m.code,
            name: m.name,
            country: m.country,
            countryName: m.countryName,
            airportCount: airports.length,
            airports: top,
          }
        : {
            kind: 'country',
            code: m.code,
            name: m.name,
            airportCount: airports.length,
            airports: top,
          };
    });
  }

  /**
   * Every destination in an area ("anywhere", a country or a state) from the origin, with what the
   * schedule says about the day: direct flights, fastest trip, airlines. Prices come only from
   * `priceOf` (already-fetched answers): exploring never spends a fare search.
   */
  explore(q: ExploreQuery, priceOf: PriceLookup = () => null): ExploreResponse {
    const from = this.resolve(q.from, 'from');
    const s = this.schedule.source;
    const area =
      q.to === 'anywhere'
        ? { kind: 'anywhere' as const, code: 'anywhere', name: 'Anywhere' }
        : this.index.area(q.to);
    if (!area) throw new NotFoundError('No airports in that area');
    const key = `explore|${q.from.join(',')}|${q.to}|${q.date}`;
    const cached = this.exploreCache.get(key);
    const base = cached ?? this.exploreSchedule(from, area, q.date);
    if (!cached) this.exploreCache.set(key, base);
    const origins = from.map((a) => a.code);
    const destinations = base.map((d) => {
      const p = priceOf(origins, d.codes, q.date);
      return { ...d, price: p && { lowest: p.lowest, retrievedAt: p.retrievedAt } };
    });
    return {
      from: from.map(toAirportDto),
      area: { kind: area.kind, code: area.code, name: area.name },
      date: q.date,
      source: { coversFrom: s.coversFrom, coversTo: s.coversTo, season: s.season },
      destinations,
    };
  }

  private exploreSchedule(
    from: Airport[],
    area: { kind: 'anywhere' | 'region' | 'country'; code: string },
    date: string,
  ): Omit<ExploreDestinationDto, 'price'>[] {
    const s = this.schedule.source;
    const originCodes = new Set(from.map((a) => a.code));
    const fromIndia = from.every((a) => a.country === 'IN');
    const inSeason = date >= s.coversFrom && date <= s.coversTo;
    let pool: Airport[];
    if (area.kind === 'anywhere') {
      // Anywhere = every Indian airport with flights, plus the busiest cities abroad.
      pool = [
        ...this.index.airports.filter((a) => a.country === 'IN' && a.weeklyDepartures > 0),
        ...POPULAR_ABROAD.map((c) => this.index.get(c)).filter((a): a is Airport => !!a),
      ];
    } else {
      pool = this.index.airportsIn(area.code);
      // Large countries: keep the airports people fly to (scheduled in India, or medium/large).
      if (pool.length > 40) pool = pool.filter((a) => a.weeklyDepartures > 0 || a.size !== 'small');
    }
    // Not the origin itself, nor its other airports (from Delhi, Noida is not a trip).
    const originMetros = new Set(from.map((a) => a.metro).filter(Boolean));
    pool = pool.filter((a) => !originCodes.has(a.code) && !(a.metro && originMetros.has(a.metro)));

    // One entry per city: airports of a metro that are both in the pool go together.
    const groups = new Map<string, Airport[]>();
    for (const a of pool) {
      const k = a.metro && pool.some((b) => b !== a && b.metro === a.metro) ? a.metro : a.code;
      groups.set(k, [...(groups.get(k) ?? []), a]);
    }
    const out: Omit<ExploreDestinationDto, 'price'>[] = [];
    for (const [key, airports] of groups) {
      const first = airports[0] as Airport;
      const codes = airports.map((a) => a.code);
      const distance = Math.round(
        Math.min(...from.flatMap((o) => airports.map((d) => distanceKm(o, d)))),
      );
      const covered = fromIndia && airports.every((a) => a.country === 'IN') && inSeason;
      let schedule: ExploreDestinationDto['schedule'] = null;
      if (covered) {
        const direct = this.directSummary([...originCodes], codes, date);
        const found = searchItineraries(this.schedule.legs, {
          origins: [...originCodes],
          destinations: codes,
          date,
          maxStops: 1,
          locate: (c) => this.index.get(c),
        });
        schedule = {
          directPerWeek: direct.directPerWeek,
          directThatDay: direct.directThatDay,
          fastestMin: found.length ? Math.min(...found.map((i) => i.durationMin)) : null,
          fewestStops: found.length ? Math.min(...found.map((i) => i.legs.length - 1)) : null,
          airlines: direct.airlines.map((a) => a.name),
        };
      }
      out.push({
        key,
        city:
          first.metro && airports.length > 1
            ? (METROS[first.metro]?.name ?? first.city)
            : first.city,
        ...(first.regionName ? { regionName: first.regionName } : {}),
        country: first.country,
        countryName: first.countryName,
        codes,
        distanceKm: distance,
        schedule,
      });
    }
    // Most direct flights a week first (what people fly most), then nearest.
    return out.sort(
      (a, b) =>
        (b.schedule?.directPerWeek ?? -1) - (a.schedule?.directPerWeek ?? -1) ||
        (b.schedule?.fastestMin != null ? 1 : 0) - (a.schedule?.fastestMin != null ? 1 : 0) ||
        a.distanceKm - b.distanceKm,
    );
  }

  /**
   * Day by day for a route: direct flights in the schedule and any price already fetched. Used for
   * the date strip and month calendar; it never spends a fare search.
   */
  calendar(q: CalendarQuery, priceOf: PriceLookup = () => null): CalendarResponse {
    const from = this.resolve(q.from, 'from');
    const to = this.resolve(q.to, 'to');
    const s = this.schedule.source;
    const domestic = [...from, ...to].every((a) => a.country === 'IN');
    const o = new Set(from.map((a) => a.code));
    const d = new Set(to.map((a) => a.code));
    const legs = domestic
      ? this.schedule.legs.filter((l) => o.has(l.origin) && d.has(l.destination))
      : [];
    const days: CalendarResponse['days'] = [];
    for (let i = 0; i < q.days; i += 1) {
      const date = addDays(q.start, i);
      const covered = domestic && date >= s.coversFrom && date <= s.coversTo;
      let direct: number | null = null;
      let fastest: number | null = null;
      if (covered) {
        const ids = new Set<string>();
        for (const l of legs) {
          if (!runsOn(l, date)) continue;
          ids.add(`${l.airline}${l.number}${l.origin}`);
          const dur = l.durationMin;
          if (fastest === null || dur < fastest) fastest = dur;
        }
        direct = ids.size;
      }
      const p = priceOf(
        from.map((a) => a.code),
        to.map((a) => a.code),
        date,
      );
      days.push({
        date,
        direct,
        fastestDirectMin: fastest,
        lowest: p?.lowest ?? null,
        level: p?.level ?? null,
      });
    }
    return { days };
  }

  airport(code: string): AirportDto {
    const a = this.index.get(code);
    if (!a) throw new NotFoundError('Airport not found');
    return toAirportDto(a);
  }

  /** Catalogue airports for the codes; ValidationError naming any unknown code. */
  airports(codes: readonly string[], field: 'from' | 'to'): Airport[] {
    return this.resolve(codes, field);
  }

  private resolve(codes: readonly string[], field: 'from' | 'to'): Airport[] {
    const unknown = codes.filter((c) => !this.index.get(c));
    if (unknown.length) {
      throw new ValidationError(`Unknown airport code: ${unknown.join(', ')}`, [
        { path: field, message: `Unknown airport code: ${unknown.join(', ')}` },
      ]);
    }
    return codes.map((c) => this.index.get(c) as Airport);
  }

  search(q: FlightSearchQuery): FlightSearchResponse {
    const key = `${q.from.join(',')}|${q.to.join(',')}|${q.date}|${q.maxStops}`;
    const hit = this.cache.get(key);
    if (hit) return hit;

    const from = this.resolve(q.from, 'from');
    const to = this.resolve(q.to, 'to');
    if (from.some((a) => to.some((b) => a.code === b.code))) {
      throw new ValidationError('Origin and destination must differ', [
        { path: 'to', message: 'Origin and destination must differ' },
      ]);
    }
    const s = this.schedule.source;
    const distance = Math.round(Math.min(...from.flatMap((a) => to.map((b) => distanceKm(a, b)))));
    const coverage: FlightSearchResponse['coverage'] = [...from, ...to].some(
      (a) => a.country !== 'IN',
    )
      ? 'international'
      : q.date < s.coversFrom || q.date > s.coversTo
        ? 'outside-dates'
        : 'covered';

    const base = {
      from: from.map(toAirportDto),
      to: to.map(toAirportDto),
      date: q.date,
      coverage,
      source: s,
      fares: { status: 'not-connected' as const },
    };
    let result: FlightSearchResponse;
    if (coverage !== 'covered') {
      result = {
        ...base,
        summary: { directThatDay: 0, directPerWeek: 0, airlines: [], distanceKm: distance },
        itineraries: [],
      };
    } else {
      const origins = from.map((a) => a.code);
      const destinations = to.map((a) => a.code);
      const found = searchItineraries(this.schedule.legs, {
        origins,
        destinations,
        date: q.date,
        maxStops: q.maxStops,
        locate: (c) => this.index.get(c),
      });
      result = {
        ...base,
        summary: { ...this.directSummary(origins, destinations, q.date), distanceKm: distance },
        itineraries: this.toDtos(found),
      };
    }
    this.cache.set(key, result);
    return result;
  }

  /** Direct flights on the day and in the Monday–Sunday week around it, per airline. */
  private directSummary(origins: string[], destinations: string[], date: string) {
    const o = new Set(origins);
    const d = new Set(destinations);
    const legs = this.schedule.legs.filter((l) => o.has(l.origin) && d.has(l.destination));
    const monday = addDays(date, 1 - isoWeekday(date));
    const perAirline = new Map<string, Set<string>>();
    const thatDay = new Set<string>();
    for (let i = 0; i < 7; i += 1) {
      const day = addDays(monday, i);
      for (const l of legs) {
        if (!runsOn(l, day)) continue;
        const id = `${day} ${l.airline}${l.number} ${l.origin}`;
        const set = perAirline.get(l.airline) ?? new Set<string>();
        set.add(id);
        perAirline.set(l.airline, set);
        if (day === date) thatDay.add(id);
      }
    }
    const airlines = [...perAirline]
      .map(([code, ids]) => ({
        code,
        name: this.schedule.airlines[code] ?? code,
        directPerWeek: ids.size,
      }))
      .sort((a, b) => b.directPerWeek - a.directPerWeek || a.name.localeCompare(b.name));
    return {
      directThatDay: thatDay.size,
      directPerWeek: airlines.reduce((n, a) => n + a.directPerWeek, 0),
      airlines,
    };
  }

  /** Over twice the believable flying time plus half an hour: probably a stop on the way. */
  private mayStop(leg: { origin: string; destination: string; durationMin: number }): boolean {
    const a = this.index.get(leg.origin);
    const b = this.index.get(leg.destination);
    if (!a || !b) return false;
    return leg.durationMin > 2 * plausibleMinBlock(distanceKm(a, b)) + 30;
  }

  private toDtos(found: Itinerary[]): ItineraryDto[] {
    const best = found[0];
    const fastest = sortItineraries(found, 'fastest')[0];
    const earliest = sortItineraries(found, 'earliest')[0];
    return found.map((i) => {
      const tags: ItineraryDto['tags'] = [];
      if (i === best) tags.push('best');
      if (i === fastest) tags.push('fastest');
      if (i === earliest) tags.push('earliest');
      const legs = i.legs.map((d) => {
        const arrDay = Math.floor(d.arr / 1440) - Math.floor(d.dep / 1440);
        return {
          airline: d.leg.airline,
          airlineName: this.schedule.airlines[d.leg.airline] ?? d.leg.airline,
          flightNumber: `${d.leg.airline} ${d.leg.number}`,
          from: d.leg.origin,
          to: d.leg.destination,
          departDate: d.date,
          departTime: clockOf(d.dep),
          arriveDate: addDays(d.date, arrDay),
          arriveTime: clockOf(d.arr),
          durationMin: d.leg.durationMin,
          aircraft: d.leg.aircraft,
          ...(this.mayStop(d.leg) ? { mayStop: true } : {}),
        };
      });
      return {
        id: legs
          .map((l) => `${l.flightNumber.replace(' ', '')}@${l.departDate}T${l.departTime}`)
          .join('_'),
        legs,
        connections: i.connections.map((c) => ({
          airport: c.airport,
          city: this.index.get(c.airport)?.city ?? c.airport,
          waitMin: c.waitMin,
          kind: c.kind,
        })),
        durationMin: i.durationMin,
        stops: i.stops,
        selfTransfer: i.selfTransfer,
        arrivesNextDay: i.arrivesNextDay,
        distanceKm: i.distanceKm,
        tags,
      };
    });
  }
}
