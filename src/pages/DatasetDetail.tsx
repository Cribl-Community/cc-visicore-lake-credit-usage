import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLakeData } from '../data';
import { rollUp } from '../lib/aggregate';
import { assignColors } from '../lib/palette';
import { bytesToGB, formatBytes, formatCredits } from '../lib/format';
import { IngestChart, StorageTrendChart } from '../components/charts';
import type { Granularity, IngestBucket, StorageSnapshot } from '../types';

const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

export default function DatasetDetail({ dark }: { dark: boolean }) {
  const { id = '' } = useParams();
  const { settings, datasets, dailyIngest, ingestLoading, ingestError, snapshots, rangeDays } =
    useLakeData();
  const [granularity, setGranularity] = useState<Granularity>('daily');

  const dataset = datasets.find((d) => d.id === id);
  const rate = settings.creditsPerGB;
  const bytes = dataset?.metrics?.currentSizeBytes ?? 0;

  const own: IngestBucket[] = useMemo(
    () =>
      dailyIngest
        .map((b) => ({ time: b.time, bytes: { [id]: b.bytes[id] ?? 0 } }))
        .filter((b) => b.bytes[id] > 0),
    [dailyIngest, id],
  );
  const buckets = useMemo(() => rollUp(own, granularity), [own, granularity]);
  const colors = useMemo(() => assignColors([id], dark), [id, dark]);

  const ownSnapshots: StorageSnapshot[] = useMemo(
    () =>
      snapshots
        .filter((s) => s.datasets[id] != null)
        .map((s) => ({ date: s.date, totalBytes: s.datasets[id], datasets: { [id]: s.datasets[id] } })),
    [snapshots, id],
  );

  const ingestInRange = own.reduce((s, b) => s + (b.bytes[id] ?? 0), 0);

  return (
    <>
      <p>
        <Link className="back-link" to="/">
          ← All datasets
        </Link>
      </p>
      <div className="app-header" style={{ marginBottom: 12 }}>
        <h1 className="app-title">
          {id}
          <span className="sub">{dataset?.description || 'Cribl Lake dataset'}</span>
        </h1>
      </div>

      <div className="tile-grid">
        <div className="card">
          <p className="stat-label">Stored size</p>
          <p className="stat-value">{bytes > 0 ? formatBytes(bytes) : '—'}</p>
          {dataset?.metrics?.metricsDate ? (
            <p className="stat-detail">snapshot {dataset.metrics.metricsDate}</p>
          ) : null}
        </div>
        <div className="card">
          <p className="stat-label">Est. credits per month</p>
          <p className="stat-value">{bytes > 0 ? formatCredits(bytesToGB(bytes) * rate) : '—'}</p>
          <p className="stat-detail">{rate} credits/GB stored</p>
        </div>
        <div className="card">
          <p className="stat-label">Ingest, last {rangeDays}d</p>
          <p className="stat-value">{formatBytes(ingestInRange)}</p>
          <p className="stat-detail">via Stream/Edge cribl_lake destinations</p>
        </div>
      </div>

      <div className="filter-row">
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
        <span className="filter-note">Range follows the dashboard's selection ({rangeDays}d)</span>
      </div>

      <div className={`card${ingestLoading ? ' loading-dim' : ''}`}>
        <h2>Ingest into {id}</h2>
        <p className="card-sub">Bytes written per {granularity === 'daily' ? 'day' : granularity === 'weekly' ? 'week' : 'month'}</p>
        {buckets.length ? (
          <IngestChart buckets={buckets} seriesKeys={[id]} colors={colors} granularity={granularity} />
        ) : (
          <p className="empty-note">
            {ingestLoading
              ? 'Running Cribl Search — the first load can take a minute or two.'
              : ingestError
                ? `Ingest query failed: ${ingestError}`
                : 'No ingest found for this dataset in range.'}
          </p>
        )}
      </div>

      <div className="card card-section">
        <h2>Stored size over time</h2>
        <p className="card-sub">Daily snapshots recorded by this app</p>
        {ownSnapshots.length >= 2 ? (
          <StorageTrendChart
            snapshots={ownSnapshots}
            seriesKeys={[id]}
            colors={colors}
            creditsPerGB={rate}
          />
        ) : (
          <p className="empty-note">Trend appears once more than one daily snapshot exists.</p>
        )}
      </div>

      <div className="card card-section">
        <h2>Configuration</h2>
        <dl className="kv-list">
          <dt>Retention</dt>
          <dd>{dataset?.retentionPeriodInDays != null ? `${dataset.retentionPeriodInDays} days` : '—'}</dd>
          <dt>Format</dt>
          <dd>{dataset?.format ?? '—'}</dd>
          <dt>Backing storage</dt>
          <dd>{dataset?.storageLocationId ?? dataset?.bucketName ?? '—'}</dd>
          <dt>Lakehouse</dt>
          <dd>{dataset?.cacheConnection ? `yes (${dataset.cacheConnection.cacheRef ?? 'cache'})` : 'no'}</dd>
        </dl>
      </div>
    </>
  );
}
