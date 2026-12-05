import { HttpErrorResponse } from '@angular/common/http';
import type { ValidationError } from '@angular/forms/signals';

export function apiFieldErrors(
  error: unknown,
  fields: Readonly<Record<string, ValidationError.WithFieldTree['fieldTree']>>,
): ValidationError.WithFieldTree[] {
  if (!(error instanceof HttpErrorResponse) || error.status !== 422) {
    return [];
  }
  const detail: unknown = error.error?.detail;
  if (!Array.isArray(detail)) {
    return [];
  }

  const result: ValidationError.WithFieldTree[] = [];
  for (const issue of detail) {
    const location: unknown = issue?.loc;
    if (!Array.isArray(location) || location[0] !== 'body' || !Object.hasOwn(fields, location[1])) {
      continue;
    }
    const fieldTree = fields[location[1]];
    if (!result.some((entry) => entry.fieldTree === fieldTree)) {
      result.push({
        fieldTree,
        kind: 'server',
        message: 'The service rejected this value. Check this field.',
      });
    }
  }
  return result;
}

interface ValidationIssue {
  readonly msg?: unknown;
}

function detailMessage(detail: unknown): string | null {
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail)) {
    const issue = detail.find((entry): entry is ValidationIssue => {
      return typeof entry === 'object' && entry !== null && 'msg' in entry;
    });
    return typeof issue?.msg === 'string' ? issue.msg : null;
  }

  return null;
}

function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }

  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return seconds > 0 ? seconds : null;
  }

  const retryDate = Date.parse(trimmed);
  if (Number.isNaN(retryDate)) {
    return null;
  }

  const deltaSeconds = Math.ceil((retryDate - Date.now()) / 1000);
  return deltaSeconds > 0 ? deltaSeconds : null;
}

function formatRetryDuration(totalSeconds: number): string {
  if (totalSeconds < 60) {
    return `${totalSeconds} ${totalSeconds === 1 ? 'second' : 'seconds'}`;
  }

  if (totalSeconds < 3600) {
    const minutes = Math.ceil(totalSeconds / 60);
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }

  let hours = Math.floor(totalSeconds / 3600);
  let minutes = Math.ceil((totalSeconds % 3600) / 60);
  if (minutes === 60) {
    hours += 1;
    minutes = 0;
  }

  const hourLabel = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  if (minutes === 0) {
    return hourLabel;
  }
  const minuteLabel = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return `${hourLabel} ${minuteLabel}`;
}

function withTrailingPeriod(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }

  if (error.status === 0) {
    return 'The service is unavailable. Try again in a moment.';
  }

  const body =
    typeof error.error === 'object' && error.error !== null
      ? (error.error as { readonly detail?: unknown })
      : null;
  const detail = detailMessage(body?.detail);

  if (error.status === 429) {
    const retryAfter = parseRetryAfterSeconds(error.headers.get('Retry-After'));
    const base = withTrailingPeriod(detail ?? 'Too many requests');
    return retryAfter !== null
      ? `${base} Try again in ${formatRetryDuration(retryAfter)}.`
      : `${base} Try again later.`;
  }

  return detail ?? fallback;
}
