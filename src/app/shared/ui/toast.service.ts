import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  readonly id: string;
  readonly text: string;
  readonly tone: ToastTone;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly active = signal<readonly ToastMessage[]>([]);
  readonly messages = this.active.asReadonly();

  show(text: string, tone: ToastTone = 'info'): void {
    const id = crypto.randomUUID();
    this.active.update((messages) => [...messages, { id, text, tone }]);
    setTimeout(() => this.dismiss(id), 4500);
  }

  dismiss(id: string): void {
    this.active.update((messages) => messages.filter((message) => message.id !== id));
  }
}
