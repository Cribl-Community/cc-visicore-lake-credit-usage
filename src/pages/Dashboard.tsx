import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLakeData } from '../data';
import { foldOther, pickSeries, rollUp, totalsByDataset } from '../lib/aggregate';
import { assignColors } from '../lib/palette';
import { bytesToGB, formatBytes, formatCredits } from '../lib/format';
import { IngestChart, StorageTrendChart } from '../components/charts';
import type { Granularity } from '../types';

const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

const RANGES = [
  { days: 7, label: '7d' },
  { days: 30, label: '30d' },
  { days: 90, label: '90d' },
  { days: 365, label: '1y' },
];

function StatTile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="card">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      {detail ? <p className="stat-detail">{detail}</p> : null}
    </div>
  );
}

export default function Dashboard({ dark }: { dark: boolean }) {
  const {
    settings,
    datasets,
    datasetsLoading,
    dailyIngest,
    ingestLoading,
    ingestError,
    rangeDays,
    setRangeDays,
    snapshots,
    kvError,
    error,
    refresh,
  } = useLakeData();
  const [granularity, setGranularity] = useState<Granularity>('daily');
  const navigate = useNavigate();

  const rate = settings.creditsPerGB;

  const sized = useMemo(
    () =>
      [...datasets].sort(
        (a, b) => (b.metrics?.currentSizeBytes ?? 0) - (a.metrics?.currentSizeBytes ?? 0),
      ),
    [datasets],
  );
  const totalBytes = useMemo(
    () => datasets.reduce((s, d) => s + (d.metrics?.currentSizeBytes ?? 0), 0),
    [datasets],
  );
  const estMonthlyCredits = bytesToGB(totalBytes) * rate;

  // Ingest chart data
  const seriesKeys = useMemo(() => pickSeries(dailyIngest), [dailyIngest]);
  const folded = useMemo(() => foldOther(dailyIngest, seriesKeys), [dailyIngest, seriesKeys]);
  const buckets = useMemo(() => rollUp(folded, granularity), [folded, granularity]);
  const chartKeys = useMemo(() => {
    const present = new Set<string>();
    for (const b of buckets) for (const k of Object.keys(b.bytes)) present.add(k);
    const keys = seriesKeys.filter((k) => present.has(k));
    if (present.has('Other')) keys.push('Other');
    return keys;
  }, [buckets, seriesKeys]);
  const colors = useMemo(() => assignColors(chartKeys, dark), [chartKeys, dark]);
  const ingestTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [k, v] of totalsByDataset(dailyIngest)) map[k] = v;
    return map;
  }, [dailyIngest]);
  const ingestTotal = useMemo(
    () => Object.values(ingestTotals).reduce((s, v) => s + v, 0),
    [ingestTotals],
  );

  // Period scaling for the table: avg ingest and credits per selected granularity.
  const daysObserved = Math.max(dailyIngest.length, 1);
  const periodDays = granularity === 'daily' ? 1 : granularity === 'weekly' ? 7 : 30;
  const periodLabel = granularity === 'daily' ? 'day' : granularity === 'weekly' ? 'wk' : 'mo';

  // Storage trend: top 5 datasets by latest size, colors consistent with table dots
  const storageKeys = useMemo(
    () => sized.slice(0, 5).filter((d) => (d.metrics?.currentSizeBytes ?? 0) > 0).map((d) => d.id),
    [sized],
  );
  const storageColors = useMemo(() => assignColors(storageKeys, dark), [storageKeys, dark]);

  const metricsDate = sized.find((d) => d.metrics?.metricsDate)?.metrics?.metricsDate;

  return (
    <>
      {error ? (
        <div className="error-banner" role="alert">
          Failed to load some data: {error}{' '}
          <button className="icon-button" onClick={refresh}>
            Retry
          </button>
        </div>
      ) : null}

      <div className="tile-grid">
        <StatTile
          label="Total Lake storage"
          value={formatBytes(totalBytes)}
          detail={metricsDate ? `snapshot ${metricsDate}` : undefined}
        />
        <StatTile
          label="Est. credits per month"
          value={formatCredits(estMonthlyCredits)}
          detail={`${rate} credits/GB stored`}
        />
        <StatTile
          label="Datasets with data"
          value={String(sized.filter((d) => (d.metrics?.currentSizeBytes ?? 0) > 0).length)}
          detail={`${datasets.length} datasets total`}
        />
        <StatTile
          label={`Ingest to Lake, last ${rangeDays}d`}
          value={formatBytes(ingestTotal)}
          detail="via Stream/Edge cribl_lake destinations"
        />
      </div>

      <div className="filter-row">
        <div className="segmented" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button
              key={r.days}
              aria-pressed={rangeDays === r.days}
              onClick={() => setRangeDays(r.days)}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Granularity">
          {GRANULARITIES.map((g) => (
            <button
              key={g.id}
              aria-pressed={granularity === g.id}
              onClick={() => setGranularity(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
        <span className="filter-note">
          Ingest history comes from the cribl_metrics dataset (bounded by its retention).
        </span>
        <span className="refresh-spot">
          {ingestLoading || datasetsLoading ? <span className="spinner" aria-label="Loading" /> : null}
          <button className="icon-button" onClick={refresh}>
            Refresh
          </button>
        </span>
      </div>

      <div className={`card${ingestLoading ? ' loading-dim' : ''}`}>
        <h2>Ingest into Lake by dataset</h2>
        <p className="card-sub">
          Bytes written to Cribl Lake per {granularity === 'daily' ? 'day' : granularity === 'weekly' ? 'week' : 'month'}
          {chartKeys.length ? `, top ${Math.min(7, chartKeys.length)} datasets` : ''}
          {chartKeys.includes('Other') ? ' + Other' : ''}
        </p>
        {buckets.length ? (
          <IngestChart
            buckets={buckets}
            seriesKeys={chartKeys}
            colors={colors}
            granularity={granularity}
          />
        ) : (
          <p className="empty-note">
            {ingestLoading
              ? 'Running Cribl Search over cribl_metrics — the first load can take a minute or two; results are then cached for 30 minutes.'
              : ingestError
                ? `Ingest query failed: ${ingestError}`
                : 'No Lake ingest found in this range.'}
          </p>
        )}
      </div>

      <div className={`card card-section${datasetsLoading ? ' loading-dim' : ''}`}>
        <h2>Stored size & est. credits over time</h2>
        <p className="card-sub">
          Daily snapshots of per-dataset stored size, recorded by this app each day it runs
        </p>
        {snapshots.length >= 2 ? (
          <StorageTrendChart
            snapshots={snapshots}
            seriesKeys={storageKeys}
            colors={storageColors}
            creditsPerGB={rate}
          />
        ) : (
          <p className="empty-note">
            {kvError
              ? `Snapshot storage unavailable: ${kvError}`
              : snapshots.length === 1
                ? 'First snapshot recorded today — the trend line will appear as daily history accumulates.'
                : 'Snapshot history will accumulate as the app runs.'}
          </p>
        )}
      </div>

      <div className={`card card-section${datasetsLoading ? ' loading-dim' : ''}`}>
        <h2>Datasets</h2>
        <p className="card-sub">Click a dataset for its own trend view</p>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Dataset</th>
                <th className="num">Stored size</th>
                <th>Share of Lake</th>
                <th className="num">Avg ingest/{periodLabel}</th>
                <th className="num">Est. credits/{periodLabel}</th>
                <th className="num">Retention</th>
                <th>Format</th>
                <th>Lakehouse</th>
              </tr>
            </thead>
            <tbody>
              {sized.map((d) => {
                const bytes = d.metrics?.currentSizeBytes ?? 0;
                const share = totalBytes > 0 ? bytes / totalBytes : 0;
                const avgIngest = ((ingestTotals[d.id] ?? 0) / daysObserved) * periodDays;
                return (
                  <tr
                    key={d.id}
                    className="clickable"
                    onClick={() => navigate(`/dataset/${encodeURIComponent(d.id)}`)}
                  >
                    <td>
                      <span className="dataset-name">
                        <span
                          className="dot"
                          style={{
                            background: storageColors[d.id] ?? 'var(--grid)',
                          }}
                        />
                        {d.id}
                      </span>
                    </td>
                    <td className="num">{bytes > 0 ? formatBytes(bytes) : '—'}</td>
                    <td>
                      <span className="share-meter">
                        <span style={{ width: `${Math.max(share * 100, bytes > 0 ? 1 : 0)}%` }} />
                      </span>{' '}
                      <span className="filter-note">{share > 0 ? `${(share * 100).toFixed(1)}%` : ''}</span>
                    </td>
                    <td className="num">{avgIngest > 0 ? formatBytes(avgIngest) : '—'}</td>
                    <td className="num">
                      {bytes > 0 ? formatCredits(bytesToGB(bytes) * rate * (periodDays / 30)) : '—'}
                    </td>
                    <td className="num">
                      {d.retentionPeriodInDays != null ? `${d.retentionPeriodInDays}d` : '—'}
                    </td>
                    <td>{d.format ?? '—'}</td>
                    <td>{d.cacheConnection ? 'yes' : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!sized.length && !datasetsLoading ? (
          <p className="empty-note">No Lake datasets found.</p>
        ) : null}
      </div>
    </>
  );
}
