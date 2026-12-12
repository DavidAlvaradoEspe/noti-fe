import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  catchError,
  defaultIfEmpty,
  defer,
  EMPTY,
  filter,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  Subject,
  switchMap,
  takeUntil,
  tap,
  throwError,
} from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import {
  PasswordCheckRequest,
  PasswordCheckResponse,
  TokenResponse,
  UserCreate,
  UserPrivate,
  UserUpdate,
} from '../http/api-models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  private readonly storageKey = 'dispatch.access_token';
  private readonly accessToken = signal<string | null>(null);
  private readonly currentUser = signal<UserPrivate | null>(null);
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly sessionChanged = new Subject<void>();
  private generation = 0;
  private restoreRequest: Observable<boolean> | null = null;

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this.accessToken() !== null && this.user() !== null);

  constructor() {
    this.restoreAccessToken();
  }

  login(email: string, password: string): Observable<UserPrivate> {
    const body = new HttpParams().set('username', email).set('password', password);
    const headers = new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' });

    return defer(() => {
      this.clearSession();
      let generation = this.generation;
      return this.http
        .post<TokenResponse>(`${this.config.apiBaseUrl}/auth/token`, body.toString(), { headers })
        .pipe(
          filter(() => generation === this.generation),
          switchMap((response) => {
            this.setAccessToken(response.access_token);
            generation = this.generation;
            return this.fetchCurrentUser();
          }),
          catchError((error: unknown) => {
            if (generation !== this.generation) {
              return EMPTY;
            }
            this.clearSession();
            return throwError(() => error);
          }),
        );
    });
  }

  register(input: UserCreate & { invitation_code?: string }): Observable<UserPrivate> {
    return this.http.post<UserPrivate>(`${this.config.apiBaseUrl}/auth/register`, input);
  }

  checkPassword(input: PasswordCheckRequest): Observable<PasswordCheckResponse> {
    return this.http.post<PasswordCheckResponse>(
      `${this.config.apiBaseUrl}/auth/password-check`,
      input,
    );
  }

  restoreSession(): Observable<boolean> {
    if (this.isAuthenticated()) {
      return of(true);
    }
    if (!this.accessToken()) {
      return of(false);
    }

    if (!this.restoreRequest) {
      const generation = this.generation;
      const request = defer(() =>
        generation === this.generation ? this.fetchCurrentUser() : EMPTY,
      ).pipe(
        map(() => true),
        defaultIfEmpty(false),
        catchError(() => {
          if (generation === this.generation) {
            this.clearSession();
          }
          return of(false);
        }),
        finalize(() => {
          if (this.restoreRequest === request) {
            this.restoreRequest = null;
          }
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.restoreRequest = request;
    }

    return this.restoreRequest;
  }

  updateProfile(input: UserUpdate): Observable<UserPrivate> {
    const generation = this.generation;
    return defer(() => {
      if (generation !== this.generation) {
        return EMPTY;
      }
      const user = this.currentUser();
      if (!user) {
        return throwError(() => new Error('There is no active session'));
      }

      return this.http.patch<UserPrivate>(`${this.config.apiBaseUrl}/users/${user.id}`, input).pipe(
        takeUntil(this.sessionChanged),
        tap((updated) => this.currentUser.set(updated)),
      );
    });
  }

  deleteAccount(): Observable<void> {
    const generation = this.generation;
    return defer(() => {
      if (generation !== this.generation) {
        return EMPTY;
      }
      const user = this.currentUser();
      if (!user) {
        return throwError(() => new Error('There is no active session'));
      }

      return this.http.delete<void>(`${this.config.apiBaseUrl}/users/${user.id}`).pipe(
        filter(() => generation === this.generation),
        tap(() => this.clearSession()),
      );
    });
  }

  sessionGeneration(): number {
    return this.generation;
  }

  tokenSnapshot(): string | null {
    return this.accessToken();
  }

  logout(): void {
    this.clearSession();
    void this.router.navigate(['/login']);
  }

  expireSession(): void {
    if (!this.accessToken()) {
      return;
    }
    this.clearSession();
    void this.router.navigate(['/login'], { queryParams: { reason: 'expired' } });
  }

  private fetchCurrentUser(): Observable<UserPrivate> {
    return this.http.get<UserPrivate>(`${this.config.apiBaseUrl}/users/me`).pipe(
      takeUntil(this.sessionChanged),
      tap((user) => this.currentUser.set(user)),
    );
  }

  private setAccessToken(token: string): void {
    this.clearExpiryTimer();
    const expiresAt = this.readExpiry(token);
    if (!expiresAt || expiresAt <= Date.now()) {
      throw new Error('The access token is invalid or has expired');
    }

    this.invalidateRequests();
    this.accessToken.set(token);
    this.storeAccessToken(token);
    this.scheduleExpiry(expiresAt, this.generation);
  }

  private scheduleExpiry(expiresAt: number, generation: number): void {
    this.expiryTimer = setTimeout(
      () => {
        if (generation !== this.generation) {
          return;
        }
        if (expiresAt <= Date.now()) {
          this.expireSession();
        } else {
          this.scheduleExpiry(expiresAt, generation);
        }
      },
      Math.min(Math.max(0, expiresAt - Date.now()), 2_147_483_647),
    );
  }

  private restoreAccessToken(): void {
    try {
      const token = sessionStorage.getItem(this.storageKey);
      if (!token) {
        return;
      }
      this.setAccessToken(token);
    } catch {
      this.removeStoredAccessToken();
    }
  }

  private storeAccessToken(token: string): void {
    try {
      sessionStorage.setItem(this.storageKey, token);
    } catch {
      // The in-memory session still works if browser storage is unavailable.
    }
  }

  private removeStoredAccessToken(): void {
    try {
      sessionStorage.removeItem(this.storageKey);
    } catch {
      // Storage can be unavailable in hardened browser contexts.
    }
  }

  private readExpiry(token: string): number | null {
    const segments = token.split('.');
    if (segments.length !== 3 || segments.some((segment) => !/^[A-Za-z0-9_-]+$/.test(segment))) {
      return null;
    }

    try {
      const [header, payload] = segments.map((segment) =>
        atob(segment.replace(/-/g, '+').replace(/_/g, '/')),
      );
      const algorithm: unknown = JSON.parse(header)?.alg;
      const exp: unknown = JSON.parse(payload)?.exp;
      if (typeof algorithm !== 'string' || !algorithm || algorithm.toLowerCase() === 'none') {
        return null;
      }
      return typeof exp === 'number' && Number.isFinite(exp * 1000) ? exp * 1000 : null;
    } catch {
      return null;
    }
  }

  private invalidateRequests(): void {
    this.generation += 1;
    this.restoreRequest = null;
    this.sessionChanged.next();
  }

  private clearSession(): void {
    this.clearExpiryTimer();
    this.removeStoredAccessToken();
    this.accessToken.set(null);
    this.currentUser.set(null);
    this.invalidateRequests();
  }

  private clearExpiryTimer(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }
}
