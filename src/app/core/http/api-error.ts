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
        message: 'El servicio no aceptó este valor. Revisa el campo.',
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

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }

  if (error.status === 0) {
    return 'El servicio no está disponible. Confirma que FastAPI esté activo en el puerto 8000.';
  }

  const body = error.error as { readonly detail?: unknown } | null;
  return detailMessage(body?.detail) ?? fallback;
}
