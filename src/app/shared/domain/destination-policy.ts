import { ChannelType } from '../../core/http/api-models';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{4,29}$/;

export function destinationLabel(channel: ChannelType): string {
  switch (channel) {
    case 'EMAIL':
      return 'Email';
    case 'SMS':
      return 'Phone';
    case 'PUSH':
      return 'Device token';
  }
}

export function destinationPlaceholder(channel: ChannelType): string {
  switch (channel) {
    case 'EMAIL':
      return 'team@example.com';
    case 'SMS':
      return '+1 202 555 0142';
    case 'PUSH':
      return 'Paste the device token';
  }
}

export function validateDestination(channel: ChannelType, value: string): string | null {
  const destination = value.trim();
  if (!destination) {
    return 'Enter a recipient.';
  }

  switch (channel) {
    case 'EMAIL':
      return EMAIL_PATTERN.test(destination) ? null : 'Enter a valid email address.';
    case 'SMS':
      return PHONE_PATTERN.test(destination) ? null : 'Enter a valid phone number.';
    case 'PUSH':
      return destination.length >= 32
        ? null
        : 'The device token must be at least 32 characters long.';
  }
}
