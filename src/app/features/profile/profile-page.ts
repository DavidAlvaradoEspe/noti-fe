import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/http/api-error';
import { validateText } from '../../shared/forms/text-validation';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-profile-page',
  imports: [FormField, FormRoot],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly profileModel = signal({
    firstName: this.auth.user()?.first_name ?? '',
    lastName: this.auth.user()?.last_name ?? '',
    username: this.auth.user()?.username ?? '',
    phoneNumber: this.auth.user()?.phone_number ?? '',
  });
  private readonly deleteModel = signal({ confirmation: '' });

  protected readonly errorMessage = signal<string | null>(null);
  protected readonly deleteError = signal<string | null>(null);
  protected readonly confirmDelete = signal(false);

  protected readonly profileForm = form(
    this.profileModel,
    (path) => {
      validateText(path.firstName, 1, 50);
      validateText(path.lastName, 1, 50);
      validateText(path.username, 4, 50);
      validateText(path.phoneNumber, 5, 30);
    },
    { submission: { action: () => this.saveProfile() } },
  );

  protected readonly deleteForm = form(
    this.deleteModel,
    (path) => {
      validate(path.confirmation, ({ value }) =>
        value() !== this.auth.user()?.username
          ? { kind: 'usernameMismatch', message: 'The username does not match.' }
          : undefined,
      );
    },
    { submission: { action: () => this.deleteAccount() } },
  );

  protected readonly saving = computed(
    () => this.profileForm().submitting() || this.deleteForm().submitting(),
  );

  protected cancelDelete(): void {
    this.confirmDelete.set(false);
    this.deleteForm().reset({ confirmation: '' });
    this.deleteError.set(null);
  }

  private async saveProfile() {
    if (this.deleteForm().submitting()) {
      return;
    }

    const value = this.profileModel();
    this.errorMessage.set(null);
    try {
      const updated = await firstValueFrom(
        this.auth.updateProfile({
          first_name: value.firstName.trim(),
          last_name: value.lastName.trim(),
          username: value.username.trim(),
          phone_number: value.phoneNumber.trim(),
        }),
      );
      if (this.profileModel() === value) {
        this.profileForm().reset({
          firstName: updated.first_name,
          lastName: updated.last_name,
          username: updated.username,
          phoneNumber: updated.phone_number,
        });
      }
      this.toasts.show('Profile updated.', 'success');
      return;
    } catch (error) {
      const fields = this.profileForm;
      const errors = apiFieldErrors(error, {
        username: fields.username,
        first_name: fields.firstName,
        last_name: fields.lastName,
        phone_number: fields.phoneNumber,
      });
      if (errors.length > 0) {
        return errors;
      }
      this.errorMessage.set(apiErrorMessage(error, 'Could not update your profile.'));
      return;
    }
  }

  private async deleteAccount(): Promise<void> {
    if (this.profileForm().submitting()) {
      return;
    }

    this.deleteError.set(null);
    try {
      await firstValueFrom(this.auth.deleteAccount());
      await this.router.navigate(['/login']);
    } catch (error) {
      this.deleteError.set(apiErrorMessage(error, 'Could not deactivate your account.'));
    }
  }
}
