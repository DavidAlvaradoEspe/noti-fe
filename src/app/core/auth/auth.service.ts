import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  catchError,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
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

interface JwtPayload {
  readonly exp?: unknown;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  private readonly storageKey = 'dispatch.access_token';
  private readonly accessToken = signal<string | null>(null);
  private readonly currentUser = signal<UserPrivate | null>(null);
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private restoreRequest: Observable<boolean> | null = null;

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this.accessToken() !== null && this.user() !== null);

  constructor() {
    this.restoreAccessToken();
  }

  login(email: string, password: string): Observable<UserPrivate> {
    const body = new HttpParams().set('username', email).set('password', password);
    const headers = new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' });

    return this.http
      .post<TokenResponse>(`${this.config.apiBaseUrl}/auth/token`, body.toString(), { headers })
      .pipe(
        tap((response) => this.setAccessToken(response.access_token)),
        switchMap(() => this.fetchCurrentUser()),
        catchError((error: unknown) => {
          this.clearSession();
          return throwError(() => error);
        }),
      );
  }

  register(input: UserCreate): Observable<UserPrivate> {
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
      this.restoreRequest = this.fetchCurrentUser().pipe(
        map(() => true),
        catchError(() => {
          this.clearSession();
          return of(false);
        }),
        finalize(() => {
          this.restoreRequest = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }

    return this.restoreRequest;
  }

  updateProfile(input: UserUpdate): Observable<UserPrivate> {
    const user = this.currentUser();
    if (!user) {
      return throwError(() => new Error('No hay una sesión activa'));
    }

    return this.http
      .patch<UserPrivate>(`${this.config.apiBaseUrl}/users/${user.id}`, input)
      .pipe(tap((updated) => this.currentUser.set(updated)));
  }

  deleteAccount(): Observable<void> {
    const user = this.currentUser();
    if (!user) {
      return throwError(() => new Error('No hay una sesión activa'));
    }

    return this.http.delete<void>(`${this.config.apiBaseUrl}/users/${user.id}`).pipe(
      tap(() => {
        this.clearSession();
      }),
    );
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
    return this.http
      .get<UserPrivate>(`${this.config.apiBaseUrl}/users/me`)
      .pipe(tap((user) => this.currentUser.set(user)));
  }

  private setAccessToken(token: string): void {
    this.clearExpiryTimer();
    const expiresAt = this.readExpiry(token);
    if (!expiresAt || expiresAt <= Date.now()) {
      throw new Error('El token de acceso no es válido o ya venció');
    }

    this.accessToken.set(token);
    this.storeAccessToken(token);
    const delay = expiresAt - Date.now();
    this.expiryTimer = setTimeout(() => this.expireSession(), delay);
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
    try {
      const encodedPayload = token.split('.')[1];
      if (!encodedPayload) {
        return null;
      }
      const normalized = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      const payload = JSON.parse(atob(padded)) as JwtPayload;
      return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    } catch {
      return null;
    }
  }

  private clearSession(): void {
    this.clearExpiryTimer();
    this.removeStoredAccessToken();
    this.accessToken.set(null);
    this.currentUser.set(null);
  }

  private clearExpiryTimer(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }
}
