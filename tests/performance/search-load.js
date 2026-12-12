// k6 load test: public read path (featured + search) through the gateway.
// Run: k6 run -e BASE_URL=http://localhost:4000 tests/performance/search-load.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:4000';
const ROUTES = [
  ['BLR', 'DEL'],
  ['BOM', 'PAT'],
  ['DEL', 'CCU'],
  ['HYD', 'LKO'],
];

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-vus',
      stages: [
        { duration: '20s', target: 25 },
        { duration: '40s', target: 50 },
        { duration: '20s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:search}': ['p(95)<300'],
    'http_req_duration{endpoint:featured}': ['p(95)<300'],
  },
};

export default function () {
  const [from, to] = ROUTES[Math.floor(Math.random() * ROUTES.length)];
  const featured = http.get(`${BASE}/api/groups/featured?limit=6`, {
    tags: { endpoint: 'featured' },
  });
  check(featured, { 'featured 200': (r) => r.status === 200 });
  const search = http.get(
    `${BASE}/api/groups/search?from=${from}&to=${to}&date=2027-10-26&toleranceDays=2`,
    {
      tags: { endpoint: 'search' },
    },
  );
  check(search, { 'search 200': (r) => r.status === 200 });
  sleep(Number(__ENV.SLEEP ?? 1));
}
