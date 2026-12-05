import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'archive'
  | 'arrow-right'
  | 'close'
  | 'compose'
  | 'email'
  | 'eye'
  | 'eye-off'
  | 'info'
  | 'logout'
  | 'plus'
  | 'profile'
  | 'push'
  | 'sms';

@Component({
  selector: 'app-icon',
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      aria-hidden="true"
    >
      @switch (name()) {
        @case ('archive') {
          <path d="M4 7.5h16M6.5 7.5v11h11v-11M9.5 11h5" />
          <path d="M5 3.5h14l1 4H4l1-4Z" />
        }
        @case ('arrow-right') {
          <path d="M5 12h14M14 7l5 5-5 5" />
        }
        @case ('close') {
          <path d="M6 6l12 12M18 6 6 18" />
        }
        @case ('compose') {
          <path d="M4 20h4l11-11-4-4L4 16v4ZM13.5 6.5l4 4M12 20h8" />
        }
        @case ('email') {
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        }
        @case ('eye') {
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.5" />
        }
        @case ('eye-off') {
          <path
            d="M3 3l18 18M10 6.2c.6-.1 1.3-.2 2-.2 6.5 0 10 6 10 6a16 16 0 0 1-3.3 3.4M6 8a16 16 0 0 0-4 4s3.5 6 10 6c1.3 0 2.5-.2 3.5-.6"
          />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4M12 8h.01" />
        }
        @case ('logout') {
          <path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10" />
        }
        @case ('plus') {
          <path d="M12 5v14M5 12h14" />
        }
        @case ('profile') {
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
        }
        @case ('push') {
          <rect x="7" y="2.5" width="10" height="19" rx="2" />
          <path d="M10 5h4M11 18.5h2" />
        }
        @case ('sms') {
          <path d="M4 4h16v12H9l-5 4V4Z" />
          <path d="M8 9h8M8 12h5" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      width: 1.15rem;
      height: 1.15rem;
      flex: 0 0 auto;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppIcon {
  readonly name = input.required<IconName>();
}
