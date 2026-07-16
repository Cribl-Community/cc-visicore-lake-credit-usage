import { OTHER_KEY } from './aggregate';

/**
 * Validated categorical palette (dataviz reference instance, July 2026).
 * Fixed slot order — the ordering is the CVD-safety mechanism; never cycle
 * or generate extra hues. Past 8 series, data is folded into "Other".
 */
export const SERIES_LIGHT = [
  '#2a78d6', // blue
  '#008300', // green
  '#e87ba4', // magenta
  '#eda100', // yellow
  '#1baf7a', // aqua
  '#eb6834', // orange
  '#4a3aa7', // violet
  '#e34948', // red
];

export const SERIES_DARK = [
  '#3987e5',
  '#008300',
  '#d55181',
  '#c98500',
  '#199e70',
  '#d95926',
  '#9085e9',
  '#e66767',
];

const OTHER_LIGHT = '#898781';
const OTHER_DARK = '#898781';

/**
 * Assign a color per series key in fixed slot order. "Other" always gets the
 * muted gray so it never competes with a real dataset.
 */
export function assignColors(keys: string[], dark: boolean): Record<string, string> {
  const palette = dark ? SERIES_DARK : SERIES_LIGHT;
  const map: Record<string, string> = {};
  let slot = 0;
  for (const k of keys) {
    if (k === OTHER_KEY) {
      map[k] = dark ? OTHER_DARK : OTHER_LIGHT;
    } else {
      map[k] = palette[slot % palette.length];
      slot += 1;
    }
  }
  return map;
}
