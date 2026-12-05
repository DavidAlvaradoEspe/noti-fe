import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { apiErrorMessage } from './api-error';

describe('apiErrorMessage', () => {
  it('formats 429 responses with API detail and Retry-After in seconds', () => {
    const error = new HttpErrorResponse({
      status: 429,
      error: { detail: 'Daily email quota reached' },
      headers: new HttpHeaders({ 'Retry-After': '45' }),
    });

    expect(apiErrorMessage(error, 'Fallback.')).toBe(
      'Daily email quota reached. Try again in 45 seconds.',
    );
  });

  it('formats 429 responses with Retry-After in minutes and hours', () => {
    const minutesError = new HttpErrorResponse({
      status: 429,
      error: { detail: 'Rate limit exceeded.' },
      headers: new HttpHeaders({ 'Retry-After': '125' }),
    });
    const hoursError = new HttpErrorResponse({
      status: 429,
      error: { detail: 'Daily email quota reached' },
      headers: new HttpHeaders({ 'Retry-After': '5400' }),
    });

    expect(apiErrorMessage(minutesError, 'Fallback.')).toBe(
      'Rate limit exceeded. Try again in 3 minutes.',
    );
    expect(apiErrorMessage(hoursError, 'Fallback.')).toBe(
      'Daily email quota reached. Try again in 1 hour 30 minutes.',
    );
  });

  it('falls back cleanly when 429 has a non-JSON body from Nginx', () => {
    const error = new HttpErrorResponse({
      status: 429,
      error: '<html>429 Too Many Requests</html>',
      headers: new HttpHeaders({ 'Retry-After': '60' }),
    });

    expect(apiErrorMessage(error, 'Fallback.')).toBe('Too many requests. Try again in 1 minute.');
  });

  it('handles 429 without a Retry-After header', () => {
    const error = new HttpErrorResponse({
      status: 429,
      error: null,
    });

    expect(apiErrorMessage(error, 'Fallback.')).toBe('Too many requests. Try again later.');
  });
});
