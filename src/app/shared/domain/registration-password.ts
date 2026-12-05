const commonPasswords = new Set([
  '00000000',
  '11111111',
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '987654321',
  'abc12345',
  'admin123',
  'admin1234',
  'changeme',
  'contrasena',
  'iloveyou',
  'letmein1',
  'passw0rd',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'welcome1',
]);

export function registrationPasswordError(
  password: string,
  username: string,
  email: string,
): string | undefined {
  const characters = [...password];
  if (characters.length < 8 || characters.length > 128) {
    return 'Use 8 to 128 characters.';
  }
  if (!password.trim() || new Set(characters).size === 1) {
    return 'Use a mix of characters.';
  }

  const normalized = password.normalize('NFC').toLowerCase();
  if (commonPasswords.has(normalized)) {
    return 'Choose a less common password.';
  }
  const identifier = username.trim().normalize('NFC').toLowerCase();
  if ([...identifier].length >= 4 && normalized.includes(identifier)) {
    return 'Your password cannot contain your username.';
  }
  const emailName = email.trim().normalize('NFC').toLowerCase().split('@', 1)[0];
  if ([...emailName].length >= 4 && normalized.includes(emailName)) {
    return 'Your password cannot contain the part of your email before the @ sign.';
  }
  return undefined;
}
