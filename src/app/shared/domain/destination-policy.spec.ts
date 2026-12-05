import { describe, expect, it } from 'vitest';
import { validateDestination } from './destination-policy';

describe('destination policy', () => {
  it('accepts channel-appropriate destinations', () => {
    expect(validateDestination('EMAIL', 'ops@example.com')).toBeNull();
    expect(validateDestination('SMS', '+1 202 555 0142')).toBeNull();
    expect(validateDestination('PUSH', 'device-token-with-more-than-32-characters')).toBeNull();
  });

  it('rejects malformed destinations', () => {
    expect(validateDestination('EMAIL', 'not-an-email')).toContain('valid email');
    expect(validateDestination('SMS', 'abc')).toContain('valid phone');
    expect(validateDestination('PUSH', 'short')).toContain('32 characters');
  });

  it('rejects blank values for every channel', () => {
    expect(validateDestination('EMAIL', '  ')).toContain('recipient');
  });
});
