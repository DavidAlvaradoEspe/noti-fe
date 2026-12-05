import { PathKind, SchemaPath, validate } from '@angular/forms/signals';

export function validateText<K extends PathKind>(
  field: SchemaPath<string, 1, K>,
  min: number,
  max: number,
): void {
  validate(field, ({ value }) => {
    const length = [...value().trim()].length;
    if (length === 0) {
      return { kind: 'required', message: 'Completa este campo.' };
    }
    if (length < min || length > max) {
      return {
        kind: 'length',
        message: min === 1 ? `Máximo ${max} caracteres.` : `De ${min} a ${max} caracteres.`,
      };
    }
    return undefined;
  });
}
