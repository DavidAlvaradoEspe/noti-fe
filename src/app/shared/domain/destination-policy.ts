import { ChannelType } from '../../core/http/api-models';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{4,29}$/;

export function destinationLabel(channel: ChannelType): string {
  switch (channel) {
    case 'EMAIL':
      return 'Correo';
    case 'SMS':
      return 'Teléfono';
    case 'PUSH':
      return 'Token del dispositivo';
  }
}

export function destinationPlaceholder(channel: ChannelType): string {
  switch (channel) {
    case 'EMAIL':
      return 'equipo@dominio.com';
    case 'SMS':
      return '+593 98 765 4321';
    case 'PUSH':
      return 'Pega el token del dispositivo';
  }
}

export function validateDestination(channel: ChannelType, value: string): string | null {
  const destination = value.trim();
  if (!destination) {
    return 'Ingresa un destinatario.';
  }

  switch (channel) {
    case 'EMAIL':
      return EMAIL_PATTERN.test(destination) ? null : 'Ingresa un correo válido.';
    case 'SMS':
      return PHONE_PATTERN.test(destination) ? null : 'Ingresa un teléfono válido.';
    case 'PUSH':
      return destination.length >= 32 ? null : 'El token debe tener al menos 32 caracteres.';
  }
}
