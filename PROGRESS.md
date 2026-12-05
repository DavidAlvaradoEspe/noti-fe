# Implementation progress

Updated: 2026-12-04

## Scope

- [x] Translate all user-facing navigation, forms, validation, feedback, metadata, and dates to Spanish.
- [x] Simplify the visual system with neutral surfaces, restrained color, direct copy, fewer decorative elements, and minimal motion.
- [x] Remove the profile session/details headings and the compose preview/back action.
- [x] Replace inline delivery pills with fixed-size summaries and a status-filtered, client-paginated detail dialog that exposes every delivery field in the API contract.
- [x] Create an independent Angular 22 standalone workspace.
- [x] Preserve both existing source projects as read-only.
- [x] Vendor the FastAPI OpenAPI contract and generate TypeScript schema types.
- [x] Implement registration and OAuth2 password-form login.
- [x] Keep the active JWT in memory and persist it under one `sessionStorage` key for same-tab reloads, with no refresh flow.
- [x] Implement guarded notification list, pagination, create, edit, soft-delete, and delivery states.
- [x] Implement current-profile update, account deletion, and local logout.
- [x] Add responsive loading, empty, error, confirmation, and success states.
- [x] Add unit and mocked browser coverage.
- [x] Refresh the API contract and proxy calls for `/v1`.
- [x] Migrate authentication, notification, and profile forms to stable Angular Signal Forms.
- [x] Add password visibility, registration confirmation, and a debounced advisory registration breach check.

## Security and external boundaries

- JWT persistence is intentionally limited to `sessionStorage` under `dispatch.access_token`. The app validates expiration before restoration and clears the key on logout, expiration, authentication failure, or account deletion. The profile and other personal data remain memory-only. Because the API has no refresh-token flow, an expired access token still requires a new sign-in.
- The Angular proxy forwards `/api/v1/*` to FastAPI as `/v1/*`. The contract matches the read-only `noti-api-original` checkout and the running API on port 8000.
- Production routing needs to forward the same versioned paths to the backend.
- The target FastAPI contract protects profile update and account removal with authentication and ownership checks. The account removal endpoint deactivates the account server-side.
- E2E tests mock API responses and do not write to the backend database or trigger delivery channels.
- The current notification response embeds every delivery in one nested array and the API exposes no paginated delivery endpoint. The frontend renders only 50 delivery rows at once, but a notification with 1,000 deliveries still transfers all 1,000 records. True large-volume network scaling requires a backend delivery-list endpoint with server-side pagination and filtering.

## Validation evidence

- `npm.cmd run verify` passed with exit code 0. Angular type checking, Prettier, all 5 Vitest tests, and the production build passed. The dependency audit found zero vulnerabilities.
- `npm.cmd run test:e2e` passed with exit code 0. All 22 tests passed across desktop Chromium and Pixel 7 emulation. Coverage includes registration-only breach checks, debounce, cancellation, password visibility, breach-check errors and pending requests, registration confirmation, notification create and edit validation, profile validation, and account removal with session cleanup.
- The running API’s OpenAPI paths and schemas matched `noti-api-original`. An empty request to the password-check route returned the expected HTTP 422 both directly and through the frontend proxy.
- Port 4300 was already serving the frontend. Playwright now serves its own instance on port 4301.
- Browser tests used mocked API responses. The live smoke test exercised request validation before the external breach lookup. It did not create or update backend records or trigger deliveries.
