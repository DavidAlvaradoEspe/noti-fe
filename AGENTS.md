# Frontend repository instructions

The FastAPI service at `C:\Users\freal\PycharmProjects\noti-api` is read-only and its OpenAPI schema is the API authority. The reference frontend at `C:\Users\David\WebstormProjects\my-useless-degree-fe` is also read-only.

Keep JWT access tokens in memory and persist them only in `sessionStorage` under one application-owned key so a session survives reloads within the same browser tab. Validate token structure and expiration before restoring it, and remove it immediately on logout, expiration, authentication failure, or account deletion. Never store tokens in local storage, IndexedDB, cookies, URLs, logs, or analytics. Do not persist the user profile or other personal data. There is no refresh-token flow. Keep standalone components OnPush, state scoped, and destination policies independent of Angular. Never log tokens, passwords, recipient destinations, or personal profile data.

Run `npm run verify` and `npm run test:e2e` before claiming completion. Record actual results and external blockers in `PROGRESS.md`.
