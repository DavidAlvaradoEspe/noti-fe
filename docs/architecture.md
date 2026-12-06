# Architecture

## Boundaries

This is a separate Angular 22 application. The FastAPI project at `C:\Users\freal\PycharmProjects\noti-api` and the reference Angular project at `C:\Users\David\WebstormProjects\my-useless-degree-fe` are read-only dependencies; neither is modified by this repository.

The application uses standalone OnPush components, lazy feature routes, Signals for local UI/authentication state, and RxJS for HTTP request lifecycles. `core` owns configuration, authentication, contract types, and API clients. `features` owns account access, notification workflows, and profile management. Channel-specific destination rules live in `shared/domain` without Angular dependencies.

## API contract

`contracts/openapi.json` is a vendored snapshot produced from FastAPI's `app.openapi()` output. `npm run api:generate` produces `src/app/core/http/api.generated.ts`. The generator runs in `tools/contracts` with TypeScript 5 because its current peer range excludes the TypeScript 6 version used by Angular 22. Application-facing aliases in `api-models.ts` reference the generated schemas.

Development requests use `/api` and `proxy.conf.json` forwards them to `http://127.0.0.1:8000` while removing the prefix. This is necessary because the current FastAPI application has no CORS middleware. Production hosting must either reverse-proxy `/api` to FastAPI or add an authorized production origin to the backend in a separately approved change.

## Authentication

`POST /auth/token` receives OAuth2 password form fields (`username` contains the account email). The returned JWT is held in the private `AuthService` signal and persisted under the single `sessionStorage` key `dispatch.access_token`. It is never stored in local storage, IndexedDB, cookies, URLs, logs, or analytics. The user profile is not persisted.

The functional interceptor attaches `Authorization: Bearer` only to URLs under the configured API base. Login then fetches `/users/me` before the authenticated state becomes valid. On reload, the stored JWT must have a readable, future `exp` claim before the app restores it and fetches `/users/me`; FastAPI remains authoritative. Malformed or expired tokens, logout, account deletion, failed restoration, and authenticated API `401` responses clear both memory and `sessionStorage`. There is no refresh flow and logout is local because the API exposes no logout endpoint.

Guards improve navigation only. FastAPI must authorize protected operations.

## Known backend boundary

The current API protects `/users/me` and all `/notifications` routes, but `PATCH /users/{user_id}` and `DELETE /users/{user_id}` do not currently depend on `CurrentUser` or enforce ownership. The frontend sends its bearer token and only targets the current user's ID, but it cannot repair missing server-side authorization. This must be fixed in the backend before treating profile update/deletion as secure in an untrusted environment.

## UI and accessibility

The visual system borrows the reference project's disciplined typography and component boundaries without copying its product branding or duck artwork. The dashboard uses one desaturated teal accent, local fonts, keyboard-visible focus, semantic dialogs, responsive single-column fallbacks, skeleton loading, empty/error states, and reduced-motion handling.
