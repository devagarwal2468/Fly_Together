import { connection } from 'next/server';

/**
 * Liveness probe for Docker/orchestrators. Dependency-free and never cached; it does not check
 * the gateway, so a backend outage does not restart the web container.
 */
export async function GET() {
  await connection();
  return Response.json(
    { status: 'ok', service: 'web' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
