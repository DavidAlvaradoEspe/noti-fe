import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../core/http/api-error';
import { ChannelType } from '../../core/http/api-models';
import { NotificationApi } from '../../core/notifications/notification-api';
import {
  destinationLabel,
  destinationPlaceholder,
  validateDestination,
} from '../../shared/domain/destination-policy';
import { validateText } from '../../shared/forms/text-validation';
import { AppIcon } from '../../shared/ui/app-icon';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-notification-compose',
  imports: [FormField, FormRoot, RouterLink, AppIcon],
  templateUrl: './notification-compose.html',
  styleUrl: './notification-compose.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationCompose {
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(NotificationApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  protected readonly destinationError = signal<string | null>(null);
  protected readonly skippedEmailDuplicates = signal(0);
  protected readonly errorMessage = signal<string | null>(null);

  private readonly model = signal({
    title: '',
    content: '',
    channel: 'EMAIL' as ChannelType,
    destination: '',
    destinations: [] as string[],
  });

  protected readonly form = form(
    this.model,
    (path) => {
      validateText(path.title, 1, 100);
      validateText(path.content, 1, 1000);
      validate(path.destinations, ({ value }) =>
        value().length === 0
          ? { kind: 'required', message: 'Add at least one recipient.' }
          : undefined,
      );
    },
    { submission: { action: () => this.send() } },
  );

  protected readonly titleLength = computed(() => [...this.model().title.trim()].length);
  protected readonly contentLength = computed(() => [...this.model().content.trim()].length);

  protected clearDestinations(): void {
    this.form.destinations().reset([]);
    this.form.destination().reset('');
    this.clearEmailFeedback();
  }

  protected labelFor(channel: ChannelType): string {
    return destinationLabel(channel);
  }

  protected placeholderFor(channel: ChannelType): string {
    return destinationPlaceholder(channel);
  }

  protected addDestination(): void {
    const { channel, destination: rawDestination } = this.model();
    const destination = rawDestination.trim();
    const error = validateDestination(channel, destination);

    if (error) {
      this.destinationError.set(error);
      return;
    }
    const destinations = this.form.destinations().value;
    if (destinations().some((entry) => entry.toLowerCase() === destination.toLowerCase())) {
      this.destinationError.set('That recipient is already on the list.');
      return;
    }

    destinations.update((entries) => [...entries, destination]);
    this.form.destination().reset('');
    this.destinationError.set(null);
  }

  protected handleDestinationKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.addDestination();
    }
  }

  protected clearEmailFeedback(): void {
    this.destinationError.set(null);
    this.skippedEmailDuplicates.set(0);
  }

  protected addEmailDestinations(raw = this.model().destination): void {
    const destinations = this.form.destinations().value;
    const seen = new Set(destinations().map((entry) => entry.toLowerCase()));
    const added: string[] = [];
    const invalid: string[] = [];
    let duplicates = 0;

    for (const token of raw.split(',')) {
      const email = token.trim();
      if (!email) continue;
      if (validateDestination('EMAIL', email)) {
        invalid.push(email);
        continue;
      }
      const key = email.toLowerCase();
      if (seen.has(key)) {
        duplicates++;
      } else {
        seen.add(key);
        added.push(email);
      }
    }

    if (added.length) destinations.update((entries) => [...entries, ...added]);
    this.form.destination().reset(invalid.join(', '));
    this.skippedEmailDuplicates.set(duplicates);
    this.destinationError.set(
      invalid.length > 1
        ? `${invalid.length} invalid email addresses. Correct or remove them.`
        : invalid.length === 1
          ? 'Enter a valid email address.'
          : null,
    );
  }

  protected handleEmailPaste(event: ClipboardEvent, input: HTMLInputElement): void {
    const text = event.clipboardData?.getData('text/plain');
    if (!text?.includes(',')) return;
    event.preventDefault();
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const draft = input.value;
    this.addEmailDestinations(
      start === end ? `${draft},${text}` : `${draft.slice(0, start)}${text}${draft.slice(end)}`,
    );
  }

  protected handleEmailKeydown(event: KeyboardEvent): void {
    if (event.isComposing || (event.key !== 'Enter' && event.key !== ',')) return;
    event.preventDefault();
    this.addEmailDestinations();
  }

  protected removeDestination(destination: string): void {
    this.form
      .destinations()
      .value.update((entries) => entries.filter((entry) => entry !== destination));
  }

  private async send() {
    const value = this.model();
    this.errorMessage.set(null);
    if (value.channel === 'EMAIL' && value.destination.trim()) {
      this.destinationError.update(
        (error) => error ?? 'Add or clear the pending email addresses before sending.',
      );
      return;
    }

    try {
      const created = await firstValueFrom(
        this.api
          .create({
            title: value.title.trim(),
            content: value.content.trim(),
            channel: value.channel,
            destinations: value.destinations,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
        { defaultValue: null },
      );
      if (!created || this.destroyRef.destroyed) {
        return;
      }
      const delivered = created.deliveries.filter((item) => item.delivery_status === 'SENT').length;
      const failed = created.deliveries.filter((item) => item.delivery_status === 'FAILED').length;
      const summary = failed
        ? `${delivered} sent, ${failed} failed.`
        : `${delivered} ${delivered === 1 ? 'delivery completed' : 'deliveries completed'}.`;
      this.toasts.show(summary, failed ? 'info' : 'success');
      await this.router.navigate(['/notifications']);
      return;
    } catch (error) {
      if (this.destroyRef.destroyed) {
        return;
      }
      const errors = apiFieldErrors(error, {
        title: this.form.title,
        content: this.form.content,
        destinations: this.form.destinations,
      });
      if (errors.length > 0) {
        return errors;
      }
      this.errorMessage.set(apiErrorMessage(error, 'Could not create the notification.'));
      return;
    }
  }
}
