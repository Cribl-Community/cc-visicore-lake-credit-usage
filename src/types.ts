export interface LakeDatasetMetrics {
  currentSizeBytes: number;
  metricsDate: string;
}

export interface LakeDataset {
  id: string;
  description?: string;
  format?: string;
  retentionPeriodInDays?: number;
  bucketName?: string;
  storageLocationId?: string;
  metrics?: LakeDatasetMetrics;
  cacheConnection?: { cacheRef?: string; lakehouseConnectionType?: string };
}

export interface Lake {
  id: string;
  description?: string;
}

export interface WorkerGroup {
  id: string;
  product?: string;
}

export interface OutputConf {
  id: string;
  type: string;
  destPath?: string;
}

export type Granularity = 'daily' | 'weekly' | 'monthly';

export interface RangePreset {
  id: string;
  label: string;
  days: number;
}

/** One time bucket of per-dataset ingest, bytes keyed by dataset id. */
export interface IngestBucket {
  time: number; // bucket start, epoch ms
  bytes: Record<string, number>;
}

/** Daily storage snapshot persisted in the app KV store. */
export interface StorageSnapshot {
  date: string; // YYYY-MM-DD
  totalBytes: number;
  datasets: Record<string, number>;
}

export interface AppSettings {
  /** Credits per GB stored (30-day retention basis). */
  creditsPerGB: number;
  /** Which lake to monitor. */
  lakeId: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  creditsPerGB: 0.05,
  lakeId: 'default',
};

export interface SearchJob {
  id: string;
  status?: string;
  query?: string;
}
