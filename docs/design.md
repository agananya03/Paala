# Paala — P3 Design Notes

## User and context

Paala is designed for a farmer or family member on a phone, often in Hindi. The core screen is
the Tonight dashboard: one risk level, the coldest hour and approximate canopy temperature,
a clear action, and a chart that explains why. Setup asks only what the model needs: field
location, crop, sowing date, power window, language and optional email.

## Frontend architecture

- `web/app/` — App Router pages (`/`, `/setup`, `/field/[id]`, `/replay`) with shared layout/header.
- `web/lib/i18n.tsx` — simple Hindi/English dictionary and context provider; default Hindi,
  persisted in `localStorage`.
- `web/lib/api.ts` — typed API client with `NEXT_PUBLIC_USE_MOCKS` switch; mock mode uses local
  fixtures so pages can be built and tested without AWS.
- `web/components/` — reusable UI: Tonight view, Recharts charts, LevelBadge, Leaflet map pin,
  Telegram link/QR card, audio player (shown when an audio URL is supplied by the API).

## UX decisions

- **Hindi first:** default language is Hindi; all visible strings exist in both `hi` and `en`.
- **Decision before data:** level badge and advice card appear before the chart; technical
  detail (GDD/DAS, sigma, observed) is secondary.
- **Honesty:** stale data shows "Data is old: no advice right now."; power-window conflict
  tells the farmer to contact KVK rather than inventing advice; replay captions state that
  ERA5 is reanalysis, coarser than a station and often warmer on calm clear nights.
- **Mobile first:** single-column layout tested at 375px; controls use native inputs/time/date
  pickers where practical.
- **Accessibility:** semantic headings, labels for inputs, `aria-label` on level badge/chart,
  visible focus styles, contrast-conscious colours.

## Known limitations / integration notes

- Tonight audio player only appears when the response includes an `audioUrl`; the current P3
  API contract returns pure model output and no presigned audio endpoint exists yet.
- Replay ±σ band is drawn around the forecast minimum 2m temperature; observed is ERA5 screen
  temperature (`minT2m`), not canopy temperature. Confirm with P1 before changing semantics.
- Leaflet is dynamically imported client-side with SSR disabled; map default is Fatehpur
  (27.99, 74.95).
- Replay presets: 11–12 Jan 2026 (`night: 2026-01-11`), 24–25 Jan 2026 (`night: 2026-01-24`),
  25–26 Jan 2026 (`night: 2026-01-25`).
