import { describe, expect, it } from 'vitest';
import { validateDestination } from './destination-policy';

describe('destination policy', () => {
  it('accepts channel-appropriate destinations', () => {
    expect(validateDestination('EMAIL', 'ops@example.com')).toBeNull();
    expect(validateDestination('SMS', '+593 98 765 4321')).toBeNull();
    expect(validateDestination('PUSH', 'device-token-with-more-than-32-characters')).toBeNull();
  });

  it('rejects malformed destinations', () => {
    expect(validateDestination('EMAIL', 'not-an-email')).toContain('correo válido');
    expect(validateDestination('SMS', 'abc')).toContain('teléfono válido');
    expect(validateDestination('PUSH', 'short')).toContain('32 caracteres');
  });

  it('rejects blank values for every channel', () => {
    expect(validateDestination('EMAIL', '  ')).toContain('destinatario');
  });
});
