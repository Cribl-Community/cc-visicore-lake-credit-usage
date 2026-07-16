import type { Granularity, IngestBucket } from '../types';

export const OTHER_KEY = 'Other';
export const MAX_SERIES = 7;

/**
 * Convert wide search rows ({ _time, "cribl_lake:<outputId>": bytes, ... })
 * into daily buckets keyed by Lake dataset id, using the output -> dataset map.
 * Unmapped outputs fall back to the output name so no bytes are dropped silently.
 */
export function rowsToDailyBuckets(
  rows: Record<string, unknown>[],
  outputMap: Record<string, string>,
  knownDatasets: Set<string>,
): IngestBucket[] {
  const buckets: IngestBucket[] = [];
  for (const row of rows) {
    const t = Number(row._time);
    if (!Number.isFinite(t)) continue;
    const bytes: Record<string, number> = {};
    for (const [key, val] of Object.entries(row)) {
      if (!key.startsWith('cribl_lake:')) continue;
      const v = Number(val);
      if (!Number.isFinite(v) || v <= 0) continue;
      const outputId = key.slice('cribl_lake:'.length);
      const dataset =
        outputMap[outputId] ?? (knownDatasets.has(outputId) ? outputId : `${outputId} (deleted output)`);
      bytes[dataset] = (bytes[dataset] ?? 0) + v;
    }
    buckets.push({ time: t * 1000, bytes });
  }
  return buckets.sort((a, b) => a.time - b.time);
}

function bucketStart(epochMs: number, granularity: Granularity): number {
  const d = new Date(epochMs);
  if (granularity === 'daily') {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  if (granularity === 'weekly') {
    const day = d.getDay(); // week starts Monday
    const diff = (day + 6) % 7;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff).getTime();
  }
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** Roll daily buckets up to the requested granularity (calendar weeks/months). */
export function rollUp(daily: IngestBucket[], granularity: Granularity): IngestBucket[] {
  if (granularity === 'daily') return daily;
  const byStart = new Map<number, Record<string, number>>();
  for (const b of daily) {
    const start = bucketStart(b.time, granularity);
    const acc = byStart.get(start) ?? {};
    for (const [k, v] of Object.entries(b.bytes)) acc[k] = (acc[k] ?? 0) + v;
    byStart.set(start, acc);
  }
  return [...byStart.entries()]
    .map(([time, bytes]) => ({ time, bytes }))
    .sort((a, b) => a.time - b.time);
}

/** Total bytes per dataset across a set of buckets, descending. */
export function totalsByDataset(buckets: IngestBucket[]): [string, number][] {
  const totals: Record<string, number> = {};
  for (const b of buckets) {
    for (const [k, v] of Object.entries(b.bytes)) totals[k] = (totals[k] ?? 0) + v;
  }
  return Object.entries(totals).sort((a, b) => b[1] - a[1]);
}

/**
 * Pick the series to draw: top N datasets by volume, everything else folded
 * into "Other". Returns the kept keys in descending-volume order (stable for
 * the whole fetched range, so granularity toggles never repaint survivors).
 */
export function pickSeries(daily: IngestBucket[], max = MAX_SERIES): string[] {
  const ranked = totalsByDataset(daily).map(([k]) => k);
  if (ranked.length <= max + 1) return ranked;
  return ranked.slice(0, max);
}

/** Fold non-kept series into "Other" within each bucket. */
export function foldOther(buckets: IngestBucket[], keep: string[]): IngestBucket[] {
  const keepSet = new Set(keep);
  return buckets.map((b) => {
    const bytes: Record<string, number> = {};
    for (const [k, v] of Object.entries(b.bytes)) {
      const key = keepSet.has(k) ? k : OTHER_KEY;
      bytes[key] = (bytes[key] ?? 0) + v;
    }
    return { time: b.time, bytes };
  });
}
