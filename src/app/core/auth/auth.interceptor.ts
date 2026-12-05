import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { APP_CONFIG } from '../config/app-config';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const config = inject(APP_CONFIG);
  const token = auth.tokenSnapshot();
  const generation = auth.sessionGeneration();
  const isApiRequest =
    request.url.startsWith(`${config.apiBaseUrl}/`) &&
    !request.url.startsWith(`${config.apiBaseUrl}/auth/`);

  const authorizedRequest =
    isApiRequest && token
      ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : request;

  return next(authorizedRequest).pipe(
    catchError((error: unknown) => {
      if (
        isApiRequest &&
        token &&
        generation === auth.sessionGeneration() &&
        error instanceof HttpErrorResponse &&
        error.status === 401
      ) {
        auth.expireSession();
      }
      return throwError(() => error);
    }),
  );
};
