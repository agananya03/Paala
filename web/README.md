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
npm run dev
```

Visit `http://localhost:3000/demo` in development for a public Fatehpur forecast.
This runs the repository's Python model against Open-Meteo and requires Python, numpy,
jsonschema and internet access. Mock API responses are available only to Vitest.

For a local chat demo, leave `NEXT_PUBLIC_API_URL` empty and open Ask Paala on
the homepage. The development server calls the Python guide and the historical
January replay without AWS. Try “Sarso mein paani kab du?” then “Kyun?”.
The selected language controls the reply. Recent turns stay in the active
conversation and switching fields resets it. Production requires the API URL.

Private pages require a deployed SAM stack. Set the stack's `WebOrigin` parameter to
the exact frontend origin without a trailing slash. The development default is
`http://localhost:3000`. Configure these public values from the stack outputs and restart
Next.js or rebuild the hosted frontend.

| Frontend variable | Stack output |
|---|---|
| NEXT_PUBLIC_API_URL | ApiUrl |
| NEXT_PUBLIC_COGNITO_ISSUER | CognitoIssuer |
| NEXT_PUBLIC_COGNITO_CLIENT_ID | CognitoClientId |
| NEXT_PUBLIC_COGNITO_DOMAIN | CognitoDomain |

Use the Cognito sign-in page to register, verify an email or recover a password.
The browser uses authorization code flow with PKCE and tab-scoped session storage.
Do not configure a client secret. The API rejects ID tokens and requires an access token.
Older fields without an owner stay inaccessible until a trusted operator verifies ownership.
Never infer ownership from a field ID, phone number or an unverified email.

## Checks

```bash
npm test           # Vitest + React Testing Library
npm run typecheck
npm run build
```

## Deployment notes (P2 owns AWS deployment)

- App root: `web/`
- Build command: `npm run build`
- Set the four deployment values above before building. Use `NEXT_PUBLIC_USE_MOCKS=0`.
- Dynamic route `/field/[id]` uses client-side routing; Amplify SSR hosting is the simplest fit.
- Leaflet tiles require outbound browser access to `tile.openstreetmap.org`.
