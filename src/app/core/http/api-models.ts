import type { components } from './api.generated';

export type ChannelType = components['schemas']['ChannelType'];
export type DeliveryStatus = components['schemas']['DeliveryStatus'];
export type TokenResponse = components['schemas']['Token'];
export type PasswordCheckRequest = components['schemas']['PasswordCheckRequest'];
export type PasswordCheckResponse = components['schemas']['PasswordCheckResponse'];
export type UserPublic = components['schemas']['UserPublic'];
export type UserPrivate = components['schemas']['UserPrivate'];
export type UserCreate = components['schemas']['UserCreate'];
export type UserUpdate = components['schemas']['UserUpdate'];
export type NotificationDelivery = components['schemas']['NotificationDeliveryResponse'];
export type NotificationRecord = components['schemas']['NotificationResponse'];
export type NotificationCreate = components['schemas']['NotificationCreate'];
export type NotificationUpdate = components['schemas']['NotificationUpdate'];

export interface PaginatedResponse<T> {
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly items: readonly T[];
}
