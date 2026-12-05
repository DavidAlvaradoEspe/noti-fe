# Architecture

## Boundaries

This is a separate Angular 22 application. The FastAPI project at `C:\Users\freal\PycharmProjects\noti-api-original` and the reference Angular project at `C:\Users\David\WebstormProjects\my-useless-degree-fe` are read-only dependencies; neither is modified by this repository.

The application uses standalone OnPush components, lazy feature routes, Signals for local UI/authentication state, and RxJS for HTTP request lifecycles. `core` owns configuration, authentication, contract types, and API clients. `features` owns account access, notification workflows, and profile management. Channel-specific destination rules live in `shared/domain` without Angular dependencies.

## API contract

`contracts/openapi.json` is a vendored snapshot produced from FastAPI's `app.openapi()` output. `npm run api:generate` produces `src/app/core/http/api.generated.ts`. The generator runs in `tools/contracts` with TypeScript 5 because its current peer range excludes the TypeScript 6 version used by Angular 22. Application-facing aliases in `api-models.ts` reference the generated schemas.

The frontend uses `/api/v1`. The development proxy strips `/api` and forwards `/v1` to `http://127.0.0.1:8000`. Production hosting can use the same reverse-proxy behavior.

## Authentication

`POST /v1/auth/token` receives OAuth2 password form fields (`username` contains the account email). The returned JWT is held in the private `AuthService` signal and persisted under the single `sessionStorage` key `dispatch.access_token`. It is never stored in local storage, IndexedDB, cookies, URLs, logs, or analytics. The user profile is not persisted.

The functional interceptor attaches `Authorization: Bearer` to URLs under the configured API base, with a public exception for the password check. Login then fetches `/v1/users/me` before the authenticated state becomes valid. On reload, the stored JWT must have a readable, future `exp` claim before the app restores it and fetches `/v1/users/me`; FastAPI remains authoritative. Malformed or expired tokens, logout, account deletion, failed restoration, and authenticated API `401` responses clear both memory and `sessionStorage`. There is no refresh flow and logout is local because the API exposes no logout endpoint.

FastAPI authorizes protected routes and enforces ownership on profile update and deletion. The deployed API contract uses account deactivation internally for the delete operation.

Registration uses a debounced, advisory `POST /v1/auth/password-check` request. The password travels in the JSON body. The browser displays a warning only for a positive breach result, and account creation can proceed regardless of the check result or availability.

## UI and accessibility

The visual system borrows the reference project's disciplined typography and component boundaries without copying its product branding or duck artwork. The dashboard uses one desaturated teal accent, local fonts, keyboard-visible focus, semantic dialogs, responsive single-column fallbacks, skeleton loading, empty/error states, and reduced-motion handling.
