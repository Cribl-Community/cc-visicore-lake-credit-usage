const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const v = bytes / 1024 ** i;
  return `${v.toFixed(v >= 100 ? 0 : digits)} ${BYTE_UNITS[i]}`;
}

export function bytesToGB(bytes: number): number {
  return bytes / 1024 ** 3;
}

export function formatCredits(credits: number): string {
  if (!Number.isFinite(credits)) return '—';
  if (credits === 0) return '0';
  if (credits < 0.01) return '<0.01';
  if (credits < 100) return credits.toFixed(2);
  return Math.round(credits).toLocaleString();
}

export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function formatDateShort(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatMonth(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

export function formatDateFull(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
