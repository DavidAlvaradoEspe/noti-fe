import {
  afterNextRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

@Directive({
  selector: 'dialog[appModal]',
  host: {
    '(cancel)': 'cancel($event)',
    '(click)': 'dismissOnBackdrop($event)',
  },
})
export class Modal {
  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
  readonly restoreFocusFallback = input<HTMLElement>();
  readonly dismiss = output<void>();

  constructor() {
    let opener: HTMLElement | null = null;
    afterNextRender({
      earlyRead: () => this.dialog.ownerDocument.activeElement,
      write: (activeElement) => {
        opener = activeElement instanceof HTMLElement ? activeElement : null;
        this.dialog.showModal();
      },
    });
    inject(DestroyRef).onDestroy(() => {
      if (!this.dialog.open) {
        return;
      }
      this.dialog.close();
      const fallback = this.restoreFocusFallback();
      queueMicrotask(() => {
        if (opener?.isConnected && opener !== this.dialog.ownerDocument.body) {
          opener.focus();
        } else if (fallback?.isConnected) {
          fallback.focus();
        }
      });
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.dismiss.emit();
  }

  protected dismissOnBackdrop(event: MouseEvent): void {
    if (event.target !== this.dialog) {
      return;
    }
    const { left, right, top, bottom } = this.dialog.getBoundingClientRect();
    if (
      event.clientX < left ||
      event.clientX > right ||
      event.clientY < top ||
      event.clientY > bottom
    ) {
      this.dismiss.emit();
    }
  }
}
