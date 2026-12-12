/**
 * Original decorative line drawing of routes between airport codes. Not a map and not data:
 * positions are schematic, there is no country outline, and nothing here claims demand.
 */
export function RouteArcs({ className }: { className?: string }) {
  const nodes = [
    { code: 'DEL', x: 150, y: 70 },
    { code: 'LKO', x: 250, y: 105 },
    { code: 'PAT', x: 345, y: 135 },
    { code: 'CCU', x: 400, y: 200 },
    { code: 'BOM', x: 70, y: 230 },
    { code: 'HYD', x: 190, y: 270 },
    { code: 'BLR', x: 170, y: 345 },
    { code: 'GAU', x: 455, y: 110 },
  ];
  const arcs: Array<[string, string, number]> = [
    ['DEL', 'PAT', -60],
    ['BOM', 'LKO', -70],
    ['BLR', 'DEL', 90],
    ['BOM', 'CCU', -90],
    ['HYD', 'PAT', -50],
    ['BLR', 'GAU', -110],
  ];
  const at = (c: string) => nodes.find((n) => n.code === c)!;
  return (
    <svg viewBox="0 0 520 400" fill="none" aria-hidden className={className}>
      {arcs.map(([a, b, bend], i) => {
        const p = at(a);
        const q = at(b);
        const mx = (p.x + q.x) / 2 + bend * 0.35;
        const my = (p.y + q.y) / 2 + bend * 0.6;
        const highlight = i === 0;
        return (
          <path
            key={`${a}-${b}`}
            d={`M${p.x} ${p.y} Q${mx} ${my} ${q.x} ${q.y}`}
            stroke={highlight ? '#E66003' : '#A3B8DF'}
            strokeWidth={highlight ? 2.25 : 1.5}
            strokeDasharray={highlight ? undefined : '2 6'}
            strokeLinecap="round"
          />
        );
      })}
      {nodes.map((n) => (
        <g key={n.code}>
          <circle
            cx={n.x}
            cy={n.y}
            r={n.code === 'DEL' || n.code === 'PAT' ? 6 : 4.5}
            fill="#FFFFFF"
            stroke="#0F2248"
            strokeWidth="2"
          />
          <text
            x={n.x + 10}
            y={n.y - 8}
            fill="#26437A"
            fontSize="13"
            fontWeight="700"
            fontFamily="var(--font-jakarta), sans-serif"
            letterSpacing="0.04em"
          >
            {n.code}
          </text>
        </g>
      ))}
    </svg>
  );
}
