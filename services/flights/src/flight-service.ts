import type {
  AirportDto,
  FlightSearchQuery,
  FlightSearchResponse,
  ItineraryDto,
  PlaceDto,
} from '@ft/contracts';
import {
  AirportIndex,
  addDays,
  clockOf,
  distanceKm,
  isoWeekday,
  runsOn,
  searchItineraries,
  sortItineraries,
  type Airport,
  type Itinerary,
  type Schedule,
} from '@ft/flights';
import { NotFoundError, ValidationError } from '@ft/platform';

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
      return { kind: 'metro', key: m.key, name: m.name, country: m.country, airports };
    });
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
