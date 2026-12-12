'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount } from '@/lib/format';
import type { Bar as BarDatum } from './chart-data';
import { CHART_1 } from './chart-data';

/* Chart text uses text tokens, never series colours (dataviz rules). */
const INK = '#0F2248';
const MUTED = '#525962';
const GRID = '#EEF0F3';
const AXIS = { fill: MUTED, fontSize: 12 };

interface TipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: unknown }>;
  unit: string;
}

function TooltipBox({ active, payload, unit }: TipProps) {
  const item = payload?.[0];
  if (!active || !item) return null;
  const d = item.payload as { label: string; value: number; fill?: string };
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-md">
      <p className="flex items-center gap-2 font-semibold text-navy-950">
        <span
          aria-hidden
          className="size-2.5 rounded-xs"
          style={{ background: d.fill ?? CHART_1 }}
        />
        {d.label}
      </p>
      <p className="mt-0.5 text-gray-600">
        <span className="font-semibold text-navy-900 tabular-nums">{formatCount(d.value)}</span>{' '}
        {unit}
      </p>
    </div>
  );
}

/** Horizontal bars, one series, value at the tip, ≤ 24px thick, 4px rounded data end. */
export function HBarChart({ data, unit }: { data: BarDatum[]; unit: string }) {
  const height = Math.max(data.length * 36 + 24, 120);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 40, bottom: 4, left: 4 }}
        barCategoryGap={8}
      >
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis
          type="category"
          dataKey="label"
          width={132}
          tick={{ ...AXIS, fill: INK }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          cursor={{ fill: '#F2F6FD' }}
          content={(p) => <TooltipBox active={p.active} payload={p.payload} unit={unit} />}
        />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.key} fill={d.fill} />
          ))}
          <LabelList dataKey="value" position="right" fill={INK} fontSize={12} fontWeight={600} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Weekly columns, single series (chart-1), hover tooltip per column. */
export function ColumnChart({
  data,
  unit,
}: {
  data: Array<{ key: string; label: string; value: number }>;
  unit: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 16, right: 8, bottom: 4, left: -16 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="label"
          tick={AXIS}
          axisLine={{ stroke: '#E0E3E7' }}
          tickLine={false}
          interval="preserveStartEnd"
        />
        <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: '#F2F6FD' }}
          content={(p) => <TooltipBox active={p.active} payload={p.payload} unit={unit} />}
        />
        <Bar
          dataKey="value"
          fill={CHART_1}
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
