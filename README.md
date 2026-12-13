# Dispatch

[![CI/CD](https://github.com/DavidAlvaradoEspe/noti-fe/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/DavidAlvaradoEspe/noti-fe/actions/workflows/ci-cd.yml)

Dispatch is a **notification workspace** built with **Angular 22**, **TypeScript**, and **Signal Forms**. Create email, SMS, and push notifications, then inspect delivery outcomes for each recipient. The frontend connects to the versioned [Noti API](https://github.com/DavidAlvaradoEspe/noti-api) built with FastAPI.

![Dispatch dashboard showing sample email, SMS, and push notifications with delivery summaries](docs/images/dispatch-dashboard.png)

_Dashboard preview with synthetic data._

## Demo & Related Project

- [Live Dispatch app](https://mysitepage.me) (hosted on AWS S3 + CloudFront)
- [Noti API source and setup instructions](https://github.com/DavidAlvaradoEspe/noti-api)
- [Live API documentation](https://api.mysitepage.me/docs) and [readiness check](https://api.mysitepage.me/health/ready)

### Quick Try in Dispatch

1. Open **Create account** and complete the registration form.
2. Sign in, open **New**, and choose a notification channel.
3. Add recipients, enter a title and message, and select **Send**. For email, paste comma-separated addresses or press Enter to add one. Select **×** on a recipient pill to remove it. The backend still enforces its delivery limits.
4. Open **View deliveries** to inspect delivery IDs and filter by status.

> The companion backend uses Amazon SES for email and simulates SMS and push. The public demo runs SES in sandbox mode, where unverified email recipients are recorded as `FAILED`. Contact me on [LinkedIn](https://www.linkedin.com/in/david-alvarado-dev/) to verify an address.

## Architecture

```mermaid
flowchart LR
    subgraph Hosting["Production Hosting"]
        DNS["Cloudflare DNS (mysitepage.me)"] --> CF["AWS CloudFront (ACM TLS + OAC)"]
        CF --> S3["Private AWS S3 Bucket"]
    end

    Browser["Browser · Angular 22 SPA"] -->|"Static assets"| DNS
    Browser -->|"Prod HTTPS + CORS: api.mysitepage.me/v1"| API["FastAPI · Noti API"]
    Browser -.->|"Local dev: /api/v1"| Proxy["Angular Dev Proxy"]
    Proxy -.->|"/v1"| API

    subgraph Pipeline["CI/CD & Contract"]
        GHA["GitHub Actions (AWS OIDC)"] -->|"s3 sync"| S3
        GHA -->|"Invalidation"| CF
        OpenAPI["contracts/openapi.json"] -->|"openapi-typescript"| Types["Generated TS Types"]
    end
```

Standalone OnPush components and lazy routes keep feature state local. Signal Forms handle field and cross-field validation, HTTP clients own API calls, and channel recipient policies live in plain TypeScript. In production, the static bundle is hosted in a private AWS S3 bucket behind CloudFront (with Origin Access Control, ACM TLS, and SPA `403`/`404` → `/index.html` fallback), fronted by Cloudflare DNS, and deployed automatically on pushes to `main` via GitHub Actions using AWS OIDC. See [the architecture notes](docs/architecture.md) for session, routing, and deployment details.

## Features

- **Account access and password feedback.** Registration checks password confirmation and gives an advisory breach warning after a 400 ms debounce. Sign-in uses the API’s OAuth2 password flow.
- **Tab-scoped sessions.** A validated JWT survives reloads in the same tab. Sign-out, expiration, and account deactivation clear the session. Late responses from a previous session cannot overwrite the current profile.
- **Notification workflows.** Create, edit, and remove notifications. Validate recipients by channel and browse a paginated notification history.
- **Delivery inspection.** Filter recipient deliveries by status and inspect each delivery ID in a keyboard-accessible dialog.
- **Profile management.** Update account details and confirm account deactivation by entering the account username.

## Prerequisites

- Node.js 24 and npm 11
- [Noti API](https://github.com/DavidAlvaradoEspe/noti-api) running on `http://127.0.0.1:8000` for the full local workflow
- Port `4300` for development and port `4301` for browser tests

## How to Run the App

Start the backend using its [local setup instructions](https://github.com/DavidAlvaradoEspe/noti-api#how-to-run-the-app), then run:

```sh
git clone https://github.com/DavidAlvaradoEspe/noti-fe.git
cd noti-fe
npm ci
npm start
```

Open `http://localhost:4300`. The development proxy forwards `/api/v1/*` to the backend as `/v1/*`.

For a production build, run `npm run build`. Angular replaces `src/environments/environment.ts` with `src/environments/environment.prod.ts` (`https://api.mysitepage.me/v1`). Serve `dist/noti-fe/browser` as static assets (for example, on AWS S3 + CloudFront with OAC) with an SPA fallback to `/index.html` for `403`/`404` responses.

## How to Run the Tests

```sh
npm run verify
npx playwright install chromium
npm run test:e2e
```

`verify` runs Angular template and TypeScript checks, formatting, Vitest, the production build, and the npm dependency audit. Playwright runs desktop Chromium and Pixel 7 emulation against mocked API responses, so browser tests need no running FastAPI instance and trigger no real deliveries. On Linux, use `npx playwright install --with-deps chromium` to install browser system dependencies.

## Tech Stack

- **Frontend** — Angular 22, Signal Forms, RxJS 7, TypeScript 6, and SCSS
- **API integration** — FastAPI, OpenAPI, and `openapi-typescript`
- **Hosting & CI/CD** — AWS S3 (private + OAC), AWS CloudFront, AWS ACM, Cloudflare DNS, and GitHub Actions (AWS OIDC)
- **Testing and tooling** — Angular CLI, Vitest, Playwright, Prettier, Node.js 24, and npm 11

## Decisions Made

- **Versioned contract with generated types.** The checked-in OpenAPI snapshot makes client expectations reviewable. When the schema changes, export the new snapshot to `contracts/openapi.json`, run `npm ci --prefix tools/contracts`, then run `npm run api:generate`.
- **Advisory breach checks during registration.** The form cancels stale requests as the password changes. A positive result prompts the user to choose a different password. Account creation can proceed if the check is pending or unavailable.
- **Session isolation.** The access token lives in memory and one `sessionStorage` key. Profile data stays in memory, and FastAPI enforces authentication and account ownership.
- **Deterministic browser tests.** Stable API fixtures exercise real navigation, form behavior, keyboard interactions, and error states without external services.

## Areas to Improve

- Add server-side delivery pagination and filtering when supported by the API. The current client paginates the deliveries embedded in each notification response.

## Project Structure

```text
.
├── .github/workflows/   # CI/CD verification and AWS OIDC deployment to S3 + CloudFront
├── contracts/           # Versioned OpenAPI snapshot
├── docs/                # Architecture notes and dashboard preview
├── public/              # Static assets and bundled fallback fonts
├── src/
│   ├── app/
│   │   ├── core/        # Auth, API configuration, generated types, and HTTP clients
│   │   ├── features/    # Registration, notifications, and profile screens
│   │   ├── layouts/     # Authenticated workspace shell
│   │   └── shared/      # Domain policies, form validation, and UI primitives
│   └── environments/    # Development and production API base URLs
├── tests/               # Playwright browser tests
└── tools/contracts/     # OpenAPI type-generation toolchain
```

## Routes & Configuration

| Route            | Purpose                                           |
| ---------------- | ------------------------------------------------- |
| `/register`      | Create an account                                 |
| `/login`         | Sign in                                           |
| `/notifications` | Browse notifications and inspect deliveries       |
| `/compose`       | Create a notification                             |
| `/profile`       | Manage account details and deactivate the account |

The API base URL is configured in [`environment.ts`](src/environments/environment.ts) (local `/api/v1`) and [`environment.prod.ts`](src/environments/environment.prod.ts) (`https://api.mysitepage.me/v1`), injected via [`app-config.ts`](src/app/core/config/app-config.ts). The local backend target and path rewrite are defined in [`proxy.conf.json`](proxy.conf.json).

## Development Approach

The frontend was built with AI-assisted implementation and review, using the backend’s OpenAPI schema as the contract and browser tests to verify behavior.

## Font Credits

Primary typography (`Mulish`, `Instrument Sans`, and `Spline Sans Mono`) is loaded via Google Fonts under the SIL Open Font License 1.1. The bundled local fallback fonts are also distributed under the SIL Open Font License 1.1; see the included notices for [DM Sans](public/assets/fonts/dm-sans-OFL.txt) and [IBM Plex Mono](public/assets/fonts/ibm-plex-mono-OFL.txt).
