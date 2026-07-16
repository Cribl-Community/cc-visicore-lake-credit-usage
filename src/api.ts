import type {
  AppSettings,
  Lake,
  LakeDataset,
  OutputConf,
  SearchJob,
  StorageSnapshot,
  WorkerGroup,
} from './types';
import { DEFAULT_SETTINGS } from './types';

declare global {
  interface Window {
    CRIBL_API_URL: string;
    CRIBL_BASE_PATH: string;
    getCriblUser: () => Promise<{ id: string; username: string; firstName?: string }>;
  }
}

const API = () => window.CRIBL_API_URL;
const SEARCH_GROUP = 'default_search';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API()}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json())?.message ?? '';
    } catch {
      /* non-JSON error body */
    }
    throw new Error(`${res.status} ${res.statusText}${detail ? ` — ${detail}` : ''} (${path})`);
  }
  return res.json() as Promise<T>;
}

interface Counted<T> {
  items: T[];
  count?: number;
}

export async function getLakes(): Promise<Lake[]> {
  const data = await apiFetch<Counted<Lake>>('/products/lake/lakes');
  return data.items ?? [];
}

export async function getLakeDatasets(lakeId: string): Promise<LakeDataset[]> {
  const data = await apiFetch<Counted<LakeDataset>>(
    `/products/lake/lakes/${encodeURIComponent(lakeId)}/datasets?includeMetrics=true`,
  );
  return data.items ?? [];
}

export async function getWorkerGroups(): Promise<WorkerGroup[]> {
  const data = await apiFetch<Counted<WorkerGroup>>('/master/groups');
  return data.items ?? [];
}

/**
 * Map Stream/Edge `cribl_lake` destinations to Lake dataset ids.
 * Metric events dimension `output` is `cribl_lake:<outputId>`; the output's
 * `destPath` is the Lake dataset it writes to.
 */
export async function getLakeOutputMap(): Promise<Record<string, string>> {
  const groups = await getWorkerGroups();
  const map: Record<string, string> = {};
  await Promise.all(
    groups
      .filter((g) => g.id !== SEARCH_GROUP)
      .map(async (g) => {
        try {
          const data = await apiFetch<Counted<OutputConf>>(
            `/m/${encodeURIComponent(g.id)}/system/outputs`,
          );
          for (const out of data.items ?? []) {
            if (out.type === 'cribl_lake' && out.destPath) {
              map[out.id] = out.destPath;
            }
          }
        } catch {
          // Fleets/groups without outputs (or no permission) — skip.
        }
      }),
  );
  return map;
}

// ---------------- Cribl Search ----------------

const jobsBase = () => `/m/${SEARCH_GROUP}/search/jobs`;

export async function submitSearch(query: string, earliest: string, latest = 'now'): Promise<string> {
  const data = await apiFetch<SearchJob | Counted<SearchJob | string>>(jobsBase(), {
    method: 'POST',
    body: JSON.stringify({ query, earliest, latest }),
  });
  // Response can be the job object, {items: [job]}, or {items: ["<id>"]} depending on version.
  const raw = typeof data === 'object' && data !== null && 'items' in data ? data.items?.[0] : data;
  const id = typeof raw === 'string' ? raw : raw?.id;
  logDebug('submitSearch response', data, '→ job id', id);
  if (!id) throw new Error('Search job submission returned no job id');
  return id;
}

export async function waitForSearch(jobId: string, timeoutMs = 300_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const data = await apiFetch<SearchJob | Counted<SearchJob>>(
      `${jobsBase()}/${encodeURIComponent(jobId)}`,
    );
    const job = 'items' in data ? data.items?.[0] : data;
    const status = job?.status ?? 'unknown';
    logDebug('search job', jobId, 'status', status);
    if (status === 'completed') return;
    if (status === 'failed' || status === 'canceled') {
      throw new Error(`Search job ${jobId} ${status}`);
    }
    if (Date.now() > deadline) throw new Error(`Search job ${jobId} timed out after ${timeoutMs / 1000}s`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/** Results endpoint returns NDJSON: first line is metadata, rest are rows. */
export async function getSearchResults(jobId: string): Promise<Record<string, unknown>[]> {
  const res = await fetch(`${API()}${jobsBase()}/${encodeURIComponent(jobId)}/results`);
  if (!res.ok) throw new Error(`${res.status} fetching search results`);
  const text = await res.text();
  const lines = text.split('\n').filter((l) => l.trim());
  const parsed = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
  return parsed.slice(1);
}

export async function runSearch(query: string, earliest: string): Promise<Record<string, unknown>[]> {
  const jobId = await submitSearch(query, earliest);
  await waitForSearch(jobId);
  return getSearchResults(jobId);
}

// ---------------- KV store (app-scoped) ----------------

export function logDebug(...args: unknown[]): void {
  console.debug('[lake-credit-usage]', ...args);
}

async function kvGet<T>(key: string): Promise<T | null> {
  const res = await fetch(`${API()}/kvstore/${key}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} reading kv ${key}`);
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function kvPut(key: string, value: unknown): Promise<void> {
  // The KV store persists the raw body. With an application/json content type
  // it parses the body to an object and stores its string coercion
  // ("[object Object]"), so always write JSON as text/plain.
  const res = await fetch(`${API()}/kvstore/${key}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`${res.status} writing kv ${key}`);
}

async function kvKeys(prefix: string): Promise<string[]> {
  const res = await fetch(`${API()}/kvstore/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefix }),
  });
  if (!res.ok) throw new Error(`${res.status} listing kv keys`);
  const data = (await res.json()) as { items?: { key?: string }[] } | string[];
  if (Array.isArray(data)) return data as string[];
  return (data.items ?? []).map((i) => (typeof i === 'string' ? i : (i.key ?? ''))).filter(Boolean);
}

// ---------------- Snapshots & settings ----------------

const SNAP_PREFIX = 'snapshots/';

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Record today's per-dataset sizes (idempotent — overwrites same-day key). */
export async function recordSnapshot(datasets: LakeDataset[]): Promise<StorageSnapshot> {
  const sizes: Record<string, number> = {};
  let total = 0;
  for (const d of datasets) {
    const b = d.metrics?.currentSizeBytes ?? 0;
    if (b > 0) {
      sizes[d.id] = b;
      total += b;
    }
  }
  const snap: StorageSnapshot = { date: todayKey(), totalBytes: total, datasets: sizes };
  await kvPut(`${SNAP_PREFIX}${snap.date}`, snap);
  return snap;
}

export async function loadSnapshots(limit = 400): Promise<StorageSnapshot[]> {
  const keys = await kvKeys(SNAP_PREFIX);
  logDebug('snapshot keys', keys);
  const recent = keys.sort().slice(-limit);
  const snaps = await Promise.all(recent.map((k) => kvGet<StorageSnapshot>(k.replace(/^\/+/, ''))));
  return snaps
    .filter(
      (s): s is StorageSnapshot =>
        !!s && typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && !!s.datasets,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

const SETTINGS_KEY = 'settings';

export async function loadSettings(): Promise<AppSettings> {
  const s = await kvGet<Partial<AppSettings>>(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function saveSettings(s: AppSettings): Promise<void> {
  await kvPut(SETTINGS_KEY, s);
}

// ---------------- Ingest history query ----------------

export const INGEST_QUERY =
  'dataset="cribl_metrics" | where output startswith "cribl_lake:" and metric == "total.out_bytes" | timestats span=1d bytes=sum(value) by output';

interface IngestCache {
  fetchedAt: number;
  rows: Record<string, unknown>[];
}

const INGEST_CACHE_TTL_MS = 30 * 60 * 1000;

// Dedupe concurrent requests (React StrictMode double-fires effects in dev,
// and each search job here takes on the order of a minute of Search compute).
const inflight = new Map<number, Promise<Record<string, unknown>[]>>();

/**
 * Fetch daily per-output Lake ingest bytes for the trailing N days.
 * Rows come back wide: { _time, "cribl_lake:<outputId>": bytes, ... }.
 * Results are cached in the app KV store for 30 minutes so reloads don't
 * re-run an expensive Cribl Search job.
 */
export async function fetchIngestDaily(days: number, force = false): Promise<Record<string, unknown>[]> {
  const pending = inflight.get(days);
  if (pending) return pending;

  const promise = (async () => {
    const cacheKey = `cache/ingest-${days}d`;
    if (!force) {
      try {
        const cached = await kvGet<IngestCache>(cacheKey);
        if (cached && Date.now() - cached.fetchedAt < INGEST_CACHE_TTL_MS && Array.isArray(cached.rows)) {
          logDebug('ingest cache hit', cacheKey, cached.rows.length, 'rows');
          return cached.rows;
        }
      } catch (e) {
        logDebug('ingest cache read failed', e);
      }
    }
    const rows = await runSearch(INGEST_QUERY, `-${days}d`);
    kvPut(cacheKey, { fetchedAt: Date.now(), rows } satisfies IngestCache).catch((e) =>
      logDebug('ingest cache write failed', e),
    );
    return rows;
  })();

  inflight.set(days, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(days);
  }
}
