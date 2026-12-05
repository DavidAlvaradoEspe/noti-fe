# Dispatch frontend

Angular 22 client for the read-only FastAPI project at `C:\Users\freal\PycharmProjects\noti-api-original`. It provides registration, tab-scoped JWT login, notification delivery management, and profile management.

## Requirements

- Node.js 24
- npm 11
- FastAPI running at `http://127.0.0.1:8000`

## Local development

```powershell
npm install
npm start
```

Open `http://localhost:4300`. The Angular development proxy forwards `/api/v1/*` to FastAPI as `/v1/*`. The access token is retained in `sessionStorage`, so reloads keep the session within the same browser tab. Closing the tab, signing out, token expiration, or an authenticated `401` clears it.

## Contract generation

The committed OpenAPI snapshot came from FastAPI's `app.openapi()` output. After an authorized backend contract update, refresh `contracts/openapi.json`, then run:

```powershell
npm run api:generate
```

The contract generator has its own TypeScript 5 tool environment under `tools/contracts`; Angular continues using TypeScript 6 without peer overrides.

## Validation

```powershell
npm run verify
npx playwright install chromium
npm run test:e2e
```

On Linux, run `npx playwright install --with-deps chromium` if system dependencies are missing.

Playwright intercepts API requests and does not create users, notifications, or deliveries in the FastAPI database.

See [docs/architecture.md](docs/architecture.md) for component boundaries, JWT behavior, and the versioned API.
