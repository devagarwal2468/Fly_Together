import { AirportSearchQuery } from '@ft/contracts';
import { searchAirports } from '@/lib/server/api/flights';

/**
 * Type-ahead for the From/To fields. The browser calls this route; it forwards to the gateway on
 * the server, so the gateway URL never reaches the client. Answers are public reference data.
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = AirportSearchQuery.safeParse(params);
  if (!query.success) {
    return Response.json({ places: [] }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const res = await searchAirports(query.data.q, query.data.limit);
  if (!res.ok) {
    return Response.json(
      { places: [], error: 'unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return Response.json(res.data, {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  });
}
