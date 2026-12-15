# Lake Credit Usage — Cribl App

A [Cribl App (Preview)](https://docs.cribl.io/apps/) that monitors **Cribl Lake usage credits per dataset**, with daily / weekly / monthly trend views. Runs entirely inside the Cribl UI against your organization's own APIs — no external services, no stored credentials.

![App type](https://img.shields.io/badge/Cribl-App%20(Preview)-blue) ![Stack](https://img.shields.io/badge/React%2019-Vite%20%2B%20Recharts-informational)

![Lake Credit Usage dashboard](docs/dashboard.png)

## What it shows

- **Overview tiles** — total Lake storage, estimated credits/month, datasets with data, ingest into Lake for the selected range.
- **Ingest into Lake by dataset** — stacked bars of bytes written to Lake per day/week/month (top 7 datasets + Other), over 7d/30d/90d/1y ranges.
- **Stored size & est. credits over time** — per-dataset storage trend built from daily snapshots the app records in its KV store (history accumulates each day the app runs).
- **Datasets table** — per-dataset stored size, share of Lake, average ingest and estimated credits at the selected granularity, retention, format, and lakehouse flag. Click a row for that dataset's own trend view.
- **Settings** — credit rate (0.05 Cribl-managed / 0.02 self-managed / custom), lake selection, and a primer on how Lake credits work.

## How Lake credits are estimated

Cribl Lake is billed on **compressed data stored** (list pricing: 0.05 credits/GB Cribl-managed, 0.02 credits/GB self-managed, 30-day retention basis; 1 credit = 1 USD on Cribl.Cloud). This app computes `stored GB × rate`, clearly labeled as an **estimate** — authoritative credit consumption lives in **Organization → FinOps Center**, which only breaks Lake usage down per workspace. Per-dataset granularity is exactly the gap this app fills.

Note: ingest *into* Lake via Stream/Edge is billed as Stream/Edge ingest, not Lake; lakehouse compute/cache consumption is not included in the storage estimate.

## Data sources (all operational Cribl APIs, via the App fetch proxy)

| Data | Source |
|---|---|
| Per-dataset stored size | `GET /products/lake/lakes/{lakeId}/datasets?includeMetrics=true` (`metrics.currentSizeBytes`, refreshed daily by Cribl) |
| Per-dataset ingest history | Cribl Search job over `cribl_metrics`: `total.out_bytes` for outputs named `cribl_lake:*`, `timestats span=1d`, rolled up client-side to weeks/months |
| Output → dataset mapping | `GET /m/{group}/system/outputs` — `cribl_lake` destinations' `destPath` |
| Storage trend | Daily per-dataset snapshots written to the app-scoped KV store (`snapshots/YYYY-MM-DD`) |
| Settings | App-scoped KV store (`settings`) |

Declared API access is in [`config/policies.yml`](config/policies.yml) (read-only paths + search job create). No external domains are used (`config/proxies.yml` is empty).

### Search-cost awareness

The ingest query is a real Cribl Search job (can take a minute or two on a 30-day window). Results are **cached in the KV store for 30 minutes** and concurrent requests are deduplicated, so reloads don't burn Search compute. The **Refresh** button bypasses the cache.

## Install

Requires a Cribl.Cloud organization on Cribl 4.18.0 or later with the **Apps (Preview)** feature available, and Workspace Admin access.

**From a GitHub Release (.tgz):**

1. Download the packaged `.tgz` from the [latest release](https://github.com/Cribl-Community/cc-visicore-lake-credit-usage/releases/latest).
2. In your workspace, go to **Apps → Add App** and upload the `.tgz`.

**From Git:**

Release tags carry a ready-to-serve Cribl pack layout (`static/` + `default/`), so you can point Cribl's Git import directly at this repo:

- Repository: `https://github.com/Cribl-Community/cc-visicore-lake-credit-usage.git`
- Ref: `latest` (rolling tag for the newest release), or a specific version tag like `v1.0.2`

Do not import from `main` — the pack layout only exists on release tags.

After installing, open the app and pick your lake and credit rate under **Settings**. The API paths the app requests are listed in [`config/policies.yml`](config/policies.yml); it calls no external domains.

## Development

Prereqs: Node 18+, a Cribl.Cloud org with Workspace Admin access, and the app created via **Apps → Add App** (which pairs Live Preview with your local dev server).

```bash
npm install
npm run dev        # then choose Live Preview in the Cribl app wizard
npm run build      # typecheck + production build
npm run lint
npm run package    # build + create the deployable .tgz (bumps version)
```

Deploy with the **Deploy** button in Live Preview, or upload the packaged `.tgz` via the Apps page.

### Project layout

```
src/
  api.ts               Cribl API client: lake datasets, search jobs, KV store, caching
  data.tsx             App-wide data provider (datasets, ingest, snapshots, settings)
  types.ts             Shared types
  lib/
    aggregate.ts       Daily→weekly/monthly rollups, top-N folding
    palette.ts         Validated categorical chart palette (light + dark)
    format.ts          Bytes/credits/date formatting
  components/charts.tsx  Stacked-bar ingest chart + storage trend lines (Recharts)
  pages/               Dashboard, DatasetDetail, Settings
config/
  policies.yml         Cribl product API paths this app requests
```

### Implementation notes

- **KV store writes must be `text/plain`** — with an `application/json` content type the KV service stores the body's string coercion (`[object Object]`).
- React Router's basename uses `CRIBL_BASE_PATH` only when the page is actually served under it; in Live Preview the dev server serves at `/` and a mismatched basename renders a blank page.
- Charts follow a validated colorblind-safe palette in both light and dark themes; series beyond the top 7 fold into "Other".

## Disclaimer

Credit figures are estimates derived from dataset size × configured rate. For billing decisions, use the FinOps Center in Cribl.Cloud.

## License

This app is licensed under the [Apache License 2.0](https://github.com/Cribl-Community/cc-visicore-lake-credit-usage/blob/main/LICENSE).
