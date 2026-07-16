import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Granularity, IngestBucket, StorageSnapshot } from '../types';
import { formatBytes, formatCredits, formatDateFull, formatDateShort, formatMonth, bytesToGB } from '../lib/format';

interface TooltipRow {
  name: string;
  value: number;
  color: string;
}

function VizTooltip({
  title,
  rows,
  footer,
}: {
  title: string;
  rows: TooltipRow[];
  footer?: string;
}) {
  return (
    <div className="viz-tooltip">
      <p className="tt-title">{title}</p>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td className="tt-name">
                <span className="tt-key" style={{ background: r.color }} />
                {r.name}
              </td>
              <td className="tt-value">{formatBytes(r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {footer ? <p className="tt-title" style={{ margin: '6px 0 0' }}>{footer}</p> : null}
    </div>
  );
}

function xTickFormatter(granularity: Granularity) {
  return (t: number) => (granularity === 'monthly' ? formatMonth(t) : formatDateShort(t));
}

const CHART_MARGIN = { top: 8, right: 12, bottom: 0, left: 4 };

function axisProps() {
  return {
    stroke: 'var(--baseline)',
    tick: { fill: 'var(--text-muted)', fontSize: 11.5 },
    tickLine: false as const,
  };
}

export function Legend({
  keys,
  colors,
  mark,
}: {
  keys: string[];
  colors: Record<string, string>;
  mark: 'rect' | 'line';
}) {
  if (keys.length < 2) return null;
  return (
    <ul className="legend">
      {keys.map((k) => (
        <li key={k}>
          <span
            className={mark === 'rect' ? 'swatch' : 'linekey'}
            style={{ background: colors[k] }}
          />
          {k}
        </li>
      ))}
    </ul>
  );
}

/** Stacked bars of per-dataset ingest, one bar per time bucket. */
export function IngestChart({
  buckets,
  seriesKeys,
  colors,
  granularity,
}: {
  buckets: IngestBucket[];
  seriesKeys: string[]; // descending volume (display order)
  colors: Record<string, string>;
  granularity: Granularity;
}) {
  const data = buckets.map((b) => ({ time: b.time, ...b.bytes }));
  // Stack bottom-up so the biggest series sits on the baseline; legend keeps display order.
  const stackOrder = [...seriesKeys].reverse();
  return (
    <>
      <div style={{ width: '100%', height: 260 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={CHART_MARGIN} barCategoryGap="25%">
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis
              dataKey="time"
              tickFormatter={xTickFormatter(granularity)}
              {...axisProps()}
              axisLine={{ stroke: 'var(--baseline)' }}
            />
            <YAxis
              tickFormatter={(v: number) => formatBytes(v, 0)}
              {...axisProps()}
              axisLine={false}
              width={62}
            />
            <Tooltip
              cursor={{ fill: 'var(--hover-wash)' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const rows = payload
                  .filter((p) => typeof p.value === 'number' && p.value > 0)
                  .map((p) => ({
                    name: String(p.dataKey),
                    value: p.value as number,
                    color: colors[String(p.dataKey)] ?? 'var(--text-muted)',
                  }))
                  .sort((a, b) => b.value - a.value);
                const total = rows.reduce((s, r) => s + r.value, 0);
                return (
                  <VizTooltip
                    title={formatDateFull(Number(label))}
                    rows={rows}
                    footer={`Total ${formatBytes(total)}`}
                  />
                );
              }}
            />
            {stackOrder.map((k, i) => (
              <Bar
                key={k}
                dataKey={k}
                stackId="ingest"
                fill={colors[k]}
                stroke="var(--surface)"
                strokeWidth={1}
                maxBarSize={24}
                radius={i === stackOrder.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend keys={seriesKeys} colors={colors} mark="rect" />
    </>
  );
}

/** Per-dataset storage size over time from daily KV snapshots. */
export function StorageTrendChart({
  snapshots,
  seriesKeys,
  colors,
  creditsPerGB,
}: {
  snapshots: StorageSnapshot[];
  seriesKeys: string[];
  colors: Record<string, string>;
  creditsPerGB: number;
}) {
  const data = snapshots.map((s) => ({
    time: new Date(`${s.date}T00:00:00`).getTime(),
    ...s.datasets,
  }));
  return (
    <>
      <div style={{ width: '100%', height: 240 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={CHART_MARGIN}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis
              dataKey="time"
              tickFormatter={formatDateShort}
              {...axisProps()}
              axisLine={{ stroke: 'var(--baseline)' }}
            />
            <YAxis
              tickFormatter={(v: number) => formatBytes(v, 0)}
              {...axisProps()}
              axisLine={false}
              width={62}
            />
            <Tooltip
              cursor={{ stroke: 'var(--baseline)', strokeWidth: 1 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const rows = payload
                  .filter((p) => typeof p.value === 'number')
                  .map((p) => ({
                    name: String(p.dataKey),
                    value: p.value as number,
                    color: colors[String(p.dataKey)] ?? 'var(--text-muted)',
                  }))
                  .sort((a, b) => b.value - a.value);
                const total = rows.reduce((s, r) => s + r.value, 0);
                return (
                  <VizTooltip
                    title={formatDateFull(Number(label))}
                    rows={rows}
                    footer={`Total ${formatBytes(total)} · est. ${formatCredits(
                      bytesToGB(total) * creditsPerGB,
                    )} credits/mo`}
                  />
                );
              }}
            />
            {seriesKeys.map((k) => (
              <Line
                key={k}
                dataKey={k}
                type="monotone"
                stroke={colors[k]}
                strokeWidth={2}
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend keys={seriesKeys} colors={colors} mark="line" />
    </>
  );
}
