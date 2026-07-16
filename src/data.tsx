import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchIngestDaily,
  getLakeDatasets,
  getLakeOutputMap,
  getLakes,
  loadSettings,
  loadSnapshots,
  logDebug,
  recordSnapshot,
  saveSettings,
} from './api';
import { rowsToDailyBuckets } from './lib/aggregate';
import type { AppSettings, IngestBucket, LakeDataset, StorageSnapshot } from './types';
import { DEFAULT_SETTINGS } from './types';

interface LakeDataValue {
  settings: AppSettings;
  updateSettings: (s: AppSettings) => Promise<void>;
  lakeIds: string[];
  datasets: LakeDataset[];
  datasetsLoading: boolean;
  dailyIngest: IngestBucket[];
  ingestLoading: boolean;
  ingestError: string | null;
  rangeDays: number;
  setRangeDays: (d: number) => void;
  snapshots: StorageSnapshot[];
  kvError: string | null;
  error: string | null;
  refresh: () => void;
}

const LakeDataContext = createContext<LakeDataValue | null>(null);

export function useLakeData(): LakeDataValue {
  const ctx = useContext(LakeDataContext);
  if (!ctx) throw new Error('useLakeData outside provider');
  return ctx;
}

export function LakeDataProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsReady, setSettingsReady] = useState(false);
  const [lakeIds, setLakeIds] = useState<string[]>([]);
  const [datasets, setDatasets] = useState<LakeDataset[]>([]);
  const [datasetsLoading, setDatasetsLoading] = useState(true);
  const [dailyIngest, setDailyIngest] = useState<IngestBucket[]>([]);
  const [ingestLoading, setIngestLoading] = useState(true);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [rangeDays, setRangeDays] = useState(30);
  const [snapshots, setSnapshots] = useState<StorageSnapshot[]>([]);
  const [kvError, setKvError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const snapshotTaken = useRef(false);
  const forceIngest = useRef(false);

  useEffect(() => {
    loadSettings()
      .then(setSettings)
      .catch(() => undefined)
      .finally(() => setSettingsReady(true));
  }, []);

  // Datasets + snapshots
  useEffect(() => {
    if (!settingsReady) return;
    let cancelled = false;
    setDatasetsLoading(true);
    (async () => {
      try {
        const [ds, lakes] = await Promise.all([
          getLakeDatasets(settings.lakeId),
          getLakes().catch(() => []),
        ]);
        if (cancelled) return;
        setDatasets(ds);
        setLakeIds(lakes.map((l) => l.id));
        setError(null);
        // Record today's storage snapshot once per app load, then read history.
        try {
          if (!snapshotTaken.current) {
            snapshotTaken.current = true;
            await recordSnapshot(ds);
          }
          const snaps = await loadSnapshots();
          if (!cancelled) {
            setSnapshots(snaps);
            setKvError(null);
          }
        } catch (e) {
          logDebug('KV snapshot error', e);
          if (!cancelled) setKvError(e instanceof Error ? e.message : String(e));
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setDatasetsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsReady, settings.lakeId, reloadTick]);

  // Ingest history (one Cribl Search job per range change / refresh)
  useEffect(() => {
    if (!settingsReady || datasetsLoading) return;
    let cancelled = false;
    setIngestLoading(true);
    setIngestError(null);
    (async () => {
      try {
        const force = forceIngest.current;
        forceIngest.current = false;
        const [rows, outputMap] = await Promise.all([
          fetchIngestDaily(rangeDays, force),
          getLakeOutputMap().catch((e) => {
            logDebug('output map error (falling back to output names)', e);
            return {} as Record<string, string>;
          }),
        ]);
        if (cancelled) return;
        logDebug('ingest rows', rows.length, 'outputMap', outputMap);
        const known = new Set(datasets.map((d) => d.id));
        setDailyIngest(rowsToDailyBuckets(rows, outputMap, known));
      } catch (e) {
        logDebug('ingest query error', e);
        if (!cancelled) setIngestError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setIngestLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady, datasetsLoading, rangeDays, reloadTick]);

  const updateSettings = useCallback(async (s: AppSettings) => {
    setSettings(s);
    await saveSettings(s);
  }, []);

  const refresh = useCallback(() => {
    forceIngest.current = true;
    setReloadTick((t) => t + 1);
  }, []);

  const value = useMemo(
    () => ({
      settings,
      updateSettings,
      lakeIds,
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
    }),
    [
      settings,
      updateSettings,
      lakeIds,
      datasets,
      datasetsLoading,
      dailyIngest,
      ingestLoading,
      ingestError,
      rangeDays,
      snapshots,
      kvError,
      error,
      refresh,
    ],
  );

  return <LakeDataContext.Provider value={value}>{children}</LakeDataContext.Provider>;
}
