import { useEffect, useState } from 'react';
import { useLakeData } from '../data';

const MANAGED_RATE = 0.05;
const SELF_MANAGED_RATE = 0.02;

export default function Settings() {
  const { settings, updateSettings, lakeIds } = useLakeData();
  const [rateMode, setRateMode] = useState<'managed' | 'self' | 'custom'>('managed');
  const [customRate, setCustomRate] = useState(settings.creditsPerGB);
  const [lakeId, setLakeId] = useState(settings.lakeId);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setCustomRate(settings.creditsPerGB);
    setLakeId(settings.lakeId);
    setRateMode(
      settings.creditsPerGB === MANAGED_RATE
        ? 'managed'
        : settings.creditsPerGB === SELF_MANAGED_RATE
          ? 'self'
          : 'custom',
    );
  }, [settings]);

  const effectiveRate =
    rateMode === 'managed' ? MANAGED_RATE : rateMode === 'self' ? SELF_MANAGED_RATE : customRate;

  const save = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await updateSettings({ creditsPerGB: effectiveRate, lakeId });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="card">
        <h2>Credit estimation</h2>
        <p className="card-sub">
          Rate used to convert stored GB into estimated credits (1 credit = 1 USD on Cribl.Cloud)
        </p>
        <div className="settings-form">
          <label className="radio-row">
            <input
              type="radio"
              name="rate"
              checked={rateMode === 'managed'}
              onChange={() => setRateMode('managed')}
            />
            <span>
              Cribl-managed storage — {MANAGED_RATE} credits/GB
              <span className="radio-desc">List rate for Lake storage managed by Cribl (30-day retention basis)</span>
            </span>
          </label>
          <label className="radio-row">
            <input
              type="radio"
              name="rate"
              checked={rateMode === 'self'}
              onChange={() => setRateMode('self')}
            />
            <span>
              Self-managed storage — {SELF_MANAGED_RATE} credits/GB
              <span className="radio-desc">List rate when Lake data lives in your own storage location</span>
            </span>
          </label>
          <label className="radio-row">
            <input
              type="radio"
              name="rate"
              checked={rateMode === 'custom'}
              onChange={() => setRateMode('custom')}
            />
            <span>
              Custom rate
              <span className="radio-desc">Use your contracted rate if it differs from list pricing</span>
              {rateMode === 'custom' ? (
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={customRate}
                  onChange={(e) => setCustomRate(Number(e.target.value))}
                  style={{ marginTop: 6 }}
                />
              ) : null}
            </span>
          </label>

          <label>
            Lake to monitor{' '}
            <select value={lakeId} onChange={(e) => setLakeId(e.target.value)}>
              {(lakeIds.length ? lakeIds : [lakeId]).map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="primary-button" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
            {saved ? <span className="save-note">Saved</span> : null}
          </div>
        </div>
      </div>

      <div className="card card-section">
        <h2>How Cribl Lake credits work</h2>
        <ul className="info-list">
          <li>
            Cribl Lake usage is billed on <strong>compressed data stored</strong>: list pricing is
            0.05 credits/GB for Cribl-managed storage and 0.02 credits/GB for self-managed storage
            locations, on a 30-day retention basis. Longer retention means the same data is stored
            (and billed) across more months.
          </li>
          <li>
            Sending data <em>into</em> Lake through Cribl Stream/Edge is billed as Stream/Edge
            ingest, not Lake. Direct HTTP ingest into Lake (bypassing Stream) is billed separately
            (~0.10 credits/GB) plus storage.
          </li>
          <li>
            Lakehouse-connected datasets carry additional lakehouse (compute + cache) credit
            consumption not included in this app's storage estimate.
          </li>
          <li>
            The numbers here are <strong>estimates from dataset size × rate</strong>. Your
            organization's authoritative credit consumption is in{' '}
            <a href="https://docs.cribl.io/billing-licensing/finops-center/" target="_blank" rel="noreferrer">
              Organization → FinOps Center
            </a>{' '}
            on Cribl.Cloud.
          </li>
          <li>
            Data sources: Lake dataset metrics (<code>currentSizeBytes</code>, refreshed daily),
            Cribl Search over <code>cribl_metrics</code> for per-dataset ingest, and daily size
            snapshots stored in this app's KV store for storage trends.
          </li>
        </ul>
      </div>
    </>
  );
}
