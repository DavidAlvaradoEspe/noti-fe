import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-region',
  template: `
    <section class="toast-region" aria-label="Status messages" aria-live="polite">
      @for (message of toasts.messages(); track message.id) {
        <div class="toast" [class]="'toast toast--' + message.tone">
          <span>{{ message.text }}</span>
          <button
            type="button"
            (click)="toasts.dismiss(message.id)"
            aria-label="Close notification"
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
      right: 1.25rem;
      bottom: 1.25rem;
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
      padding: 0.85rem 1rem;
      color: var(--ink);
      border: 1px solid var(--line-strong);
      border-left: 4px solid var(--primary);
      border-radius: var(--radius-md);
      background: var(--surface);
      box-shadow: var(--shadow);
      font-size: 0.875rem;
      pointer-events: auto;
      animation: toast-in 220ms cubic-bezier(0.2, 0, 0, 1) both;
    }

    .toast--success {
      border-left-color: var(--success);
    }
    .toast--error {
      border-left-color: var(--danger);
    }

    button {
      padding: 0.25rem 0.6rem;
      color: var(--ink-muted);
      border: 0;
      border-radius: var(--radius-pill);
      background: transparent;
      font-size: 0.8125rem;
      font-weight: 500;
      transition:
        background-color var(--ease-state),
        color var(--ease-state);
    }

    button:hover {
      color: var(--ink);
      background: var(--surface-muted);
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
