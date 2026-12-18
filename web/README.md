# Paala web app (P3)

Next.js App Router + TypeScript + Tailwind frontend for Paala.

## Routes

- `/` — landing and "What Paala is not"
- `/setup` — map pin + field registration form + Telegram link/QR
- `/field/[id]` — Tonight dashboard (level, summary, advice, chart, stale/pending/error states)
- `/replay` — historical frost-night replay with polling, observed ERA5 marker and ±σ band

## Local development

```bash
cd web
npm install
cp .env.example .env.local
# .env.local: NEXT_PUBLIC_USE_MOCKS=1
npm run dev
```

Mock mode serves data derived from `fixtures/model_output_sample.json` (copied to
`mocks/model-output-live.json`) and a synthetic replay fixture in `mocks/model-output-replay.json`.
For the real API set `NEXT_PUBLIC_USE_MOCKS=0` and `NEXT_PUBLIC_API_URL=<deployed HTTPS ApiUrl from P2>`. Do not point browser code at `localhost`; it is not reachable from a hosted preview or a farmer's phone.

## Checks

```bash
npm test           # Vitest + React Testing Library
npm run typecheck
npm run build
```

## Deployment notes (P2 owns AWS deployment)

- App root: `web/`
- Build command: `npm run build`
- Env: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_USE_MOCKS=0`
- Dynamic route `/field/[id]` uses client-side routing; Amplify SSR hosting is the simplest fit.
- Leaflet tiles require outbound browser access to `tile.openstreetmap.org`.
