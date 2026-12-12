'use client';

import dynamic from 'next/dynamic';
import type { Bar } from './chart-data';

const placeholder = (h: number) =>
  function ChartLoading() {
    return <div aria-hidden className="w-full rounded-lg bg-gray-50" style={{ height: h }} />;
  };

// Recharts is loaded only on /admin, only in the browser, and only when a chart renders.
const HBarChart = dynamic(() => import('./charts-impl').then((m) => m.HBarChart), {
  ssr: false,
  loading: placeholder(220),
});
const ColumnChart = dynamic(() => import('./charts-impl').then((m) => m.ColumnChart), {
  ssr: false,
  loading: placeholder(220),
});

export function HBars({ data, unit }: { data: Bar[]; unit: string }) {
  return <HBarChart data={data} unit={unit} />;
}

export function Columns({
  data,
  unit,
}: {
  data: Array<{ key: string; label: string; value: number }>;
  unit: string;
}) {
  return <ColumnChart data={data} unit={unit} />;
}
