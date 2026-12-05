import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { finalize, firstValueFrom } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../core/http/api-error';
import {
  ChannelType,
  DeliveryStatus,
  NotificationRecord,
  PaginatedResponse,
} from '../../core/http/api-models';
import { NotificationApi } from '../../core/notifications/notification-api';
import { validateText } from '../../shared/forms/text-validation';
import { AppIcon, IconName } from '../../shared/ui/app-icon';
import { Modal } from '../../shared/ui/modal';
import { ToastService } from '../../shared/ui/toast.service';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-notification-list',
  imports: [DatePipe, FormField, FormRoot, RouterLink, AppIcon, Modal],
  templateUrl: './notification-list.html',
  styleUrls: ['./notification-list.scss', './notification-deliveries.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationList implements OnInit {
  private readonly api = inject(NotificationApi);
  private readonly toasts = inject(ToastService);
  private readonly pageSize = 8;
  private requestedPage = 0;

  protected readonly page = signal(0);
  protected readonly result = signal<PaginatedResponse<NotificationRecord> | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly editing = signal<NotificationRecord | null>(null);
  protected readonly deleting = signal<NotificationRecord | null>(null);
  protected readonly viewingDeliveries = signal<NotificationRecord | null>(null);
  protected readonly deliveryStatusFilter = signal<DeliveryStatus | 'ALL'>('ALL');
  protected readonly deliveryPage = signal(0);
  protected readonly deliveryPageSize = 50;
  protected readonly saving = signal(false);
  protected readonly skeletonRows = [1, 2, 3, 4, 5];
  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil((this.result()?.total ?? 0) / this.pageSize)),
  );
  protected readonly rangeStart = computed(() =>
    this.result()?.total ? this.page() * this.pageSize + 1 : 0,
  );
  protected readonly rangeEnd = computed(() =>
    Math.min((this.page() + 1) * this.pageSize, this.result()?.total ?? 0),
  );
  protected readonly sentCount = computed(() =>
    (this.result()?.items ?? []).reduce(
      (total, item) =>
        total + item.deliveries.filter((delivery) => delivery.delivery_status === 'SENT').length,
      0,
    ),
  );
  protected readonly failedCount = computed(() =>
    (this.result()?.items ?? []).reduce(
      (total, item) =>
        total + item.deliveries.filter((delivery) => delivery.delivery_status === 'FAILED').length,
      0,
    ),
  );
  protected readonly filteredDeliveries = computed(() => {
    const deliveries = this.viewingDeliveries()?.deliveries ?? [];
    const filter = this.deliveryStatusFilter();
    return filter === 'ALL'
      ? deliveries
      : deliveries.filter((delivery) => delivery.delivery_status === filter);
  });
  protected readonly visibleDeliveries = computed(() => {
    const start = this.deliveryPage() * this.deliveryPageSize;
    return this.filteredDeliveries().slice(start, start + this.deliveryPageSize);
  });
  protected readonly deliveryTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredDeliveries().length / this.deliveryPageSize)),
  );
  protected readonly deliveryRangeStart = computed(() =>
    this.filteredDeliveries().length ? this.deliveryPage() * this.deliveryPageSize + 1 : 0,
  );
  protected readonly deliveryRangeEnd = computed(() =>
    Math.min((this.deliveryPage() + 1) * this.deliveryPageSize, this.filteredDeliveries().length),
  );

  private readonly editModel = signal({ title: '', content: '' });
  protected readonly editForm = form(
    this.editModel,
    (path) => {
      validateText(path.title, 1, 100);
      validateText(path.content, 1, 1000);
    },
    { submission: { action: () => this.saveEdit() } },
  );

  ngOnInit(): void {
    this.loadPage(0);
  }

  protected channelIcon(channel: ChannelType): IconName {
    return channel === 'EMAIL' ? 'email' : channel === 'SMS' ? 'sms' : 'push';
  }

  protected channelName(channel: ChannelType): string {
    return channel === 'EMAIL' ? 'Correo' : channel === 'SMS' ? 'SMS' : 'Push';
  }

  protected statusName(status: DeliveryStatus): string {
    return status === 'SENT' ? 'Enviada' : status === 'FAILED' ? 'Fallida' : 'Pendiente';
  }

  protected deliveryCount(notification: NotificationRecord, status: DeliveryStatus): number {
    return notification.deliveries.filter((delivery) => delivery.delivery_status === status).length;
  }

  protected openDeliveries(notification: NotificationRecord): void {
    this.deliveryStatusFilter.set('ALL');
    this.deliveryPage.set(0);
    this.viewingDeliveries.set(notification);
  }

  protected closeDeliveries(): void {
    this.viewingDeliveries.set(null);
  }

  protected changeDeliveryFilter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as DeliveryStatus | 'ALL';
    this.deliveryStatusFilter.set(value);
    this.deliveryPage.set(0);
  }

  protected previousDeliveryPage(): void {
    if (this.deliveryPage() > 0) {
      this.deliveryPage.update((page) => page - 1);
    }
  }

  protected nextDeliveryPage(): void {
    if (this.deliveryPage() + 1 < this.deliveryTotalPages()) {
      this.deliveryPage.update((page) => page + 1);
    }
  }

  protected openEdit(notification: NotificationRecord): void {
    this.editForm().reset({ title: notification.title, content: notification.content });
    this.editing.set(notification);
  }

  protected closeEdit(): void {
    if (!this.saving()) {
      this.editing.set(null);
    }
  }

  private async saveEdit() {
    const notification = this.editing();
    if (!notification || this.saving()) {
      return;
    }

    this.saving.set(true);
    const { title, content } = this.editModel();
    try {
      const updated = await firstValueFrom(
        this.api.update(notification.id, { title: title.trim(), content: content.trim() }),
      );
      this.result.update((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) => (item.id === updated.id ? updated : item)),
            }
          : current,
      );
      this.editing.set(null);
      this.toasts.show('Notificación actualizada.', 'success');
      return;
    } catch (error) {
      const errors = apiFieldErrors(error, {
        title: this.editForm.title,
        content: this.editForm.content,
      });
      if (errors.length > 0) {
        return errors;
      }
      this.toasts.show(apiErrorMessage(error, 'No pudimos actualizar la notificación.'), 'error');
      return;
    } finally {
      this.saving.set(false);
    }
  }

  protected closeDelete(): void {
    if (!this.saving()) {
      this.deleting.set(null);
    }
  }

  protected confirmDelete(): void {
    const notification = this.deleting();
    if (!notification || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.api
      .delete(notification.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.deleting.set(null);
          this.toasts.show('Notificación eliminada.', 'success');
          const nextPage =
            this.result()?.items.length === 1 && this.page() > 0 ? this.page() - 1 : this.page();
          this.loadPage(nextPage);
        },
        error: (error: unknown) => {
          this.toasts.show(apiErrorMessage(error, 'No pudimos eliminar la notificación.'), 'error');
        },
      });
  }

  protected previousPage(): void {
    if (this.page() > 0 && !this.loading()) {
      this.loadPage(this.page() - 1);
    }
  }

  protected nextPage(): void {
    if (this.page() + 1 < this.totalPages() && !this.loading()) {
      this.loadPage(this.page() + 1);
    }
  }

  protected retry(): void {
    this.loadPage(this.requestedPage);
  }

  private loadPage(page: number): void {
    this.requestedPage = page;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.api
      .list(this.pageSize, page * this.pageSize)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          this.page.set(page);
          this.result.set(result);
        },
        error: (error: unknown) => {
          this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar las notificaciones.'));
        },
      });
  }
}
