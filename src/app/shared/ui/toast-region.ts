import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-region',
  template: `
    <section class="toast-region" aria-label="Avisos" aria-live="polite">
      @for (message of toasts.messages(); track message.id) {
        <div class="toast" [class]="'toast toast--' + message.tone">
          <span>{{ message.text }}</span>
          <button
            type="button"
            (click)="toasts.dismiss(message.id)"
            aria-label="Dismiss notification"
          >
            Close
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    .toast-region {
      position: fixed;
      right: 1rem;
      bottom: 1rem;
      display: grid;
      width: min(24rem, calc(100vw - 2rem));
      gap: 0.6rem;
      z-index: 20;
      pointer-events: none;
    }

    .toast {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.85rem 0.95rem;
      color: var(--ink);
      border: 1px solid var(--line-strong);
      border-left: 4px solid var(--accent);
      border-radius: 0.75rem;
      background: var(--surface-raised);
      box-shadow: var(--shadow);
      font-size: 0.86rem;
      pointer-events: auto;
      animation: toast-in 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
    }

    .toast--success {
      border-left-color: var(--success);
    }
    .toast--error {
      border-left-color: var(--danger);
    }

    button {
      padding: 0;
      color: var(--ink-muted);
      border: 0;
      background: transparent;
      font-size: 0.75rem;
      font-weight: 700;
      text-decoration: underline;
    }

    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateY(0.75rem);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastRegion {
  protected readonly toasts = inject(ToastService);
}
