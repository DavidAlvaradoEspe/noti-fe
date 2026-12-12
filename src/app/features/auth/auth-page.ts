import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  Resource,
  signal,
} from '@angular/core';
import {
  email,
  form,
  FormField,
  FormRoot,
  required,
  validate,
  validateAsync,
} from '@angular/forms/signals';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map, switchMap, timer } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/http/api-error';
import { registrationPasswordError } from '../../shared/domain/registration-password';
import { validateText } from '../../shared/forms/text-validation';
import { AppIcon } from '../../shared/ui/app-icon';

type AuthMode = 'login' | 'register';

@Component({
  selector: 'app-auth-page',
  imports: [FormField, FormRoot, RouterLink, AppIcon],
  templateUrl: './auth-page.html',
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly routeData = toSignal(this.route.data, {
    initialValue: this.route.snapshot.data,
  });
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  private readonly loginModel = signal({ email: '', password: '' });
  private readonly registrationModel = signal({
    firstName: '',
    lastName: '',
    username: '',
    email: '',
    phoneNumber: '',
    invitationCode: '',
    password: '',
    repeatPassword: '',
  });
  private passwordCheck?: Resource<{ password: string; compromised: boolean } | undefined>;
  private readonly passwordWarningDismissed = linkedSignal({
    source: computed(() => this.registrationModel().password),
    computation: () => false,
  });

  protected readonly togglePassword = (visible: boolean): boolean => !visible;

  protected readonly mode = computed(() => this.routeData()['mode'] as AuthMode);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly showLoginPassword = signal(false);
  protected readonly showRegistrationPassword = signal(false);
  protected readonly showRepeatPassword = signal(false);
  protected readonly sessionExpired = computed(
    () => this.queryParams().get('reason') === 'expired',
  );
  protected readonly justRegistered = computed(
    () => this.queryParams().get('registered') === 'true',
  );

  protected readonly loginForm = form(
    this.loginModel,
    (path) => {
      required(path.email, { message: 'Enter your email address.' });
      email(path.email, { message: 'Enter a valid email address.' });
      required(path.password, { message: 'Enter your password.' });
    },
    {
      submission: { action: () => this.submitLogin() },
    },
  );

  protected readonly showPasswordWarning = computed(() => {
    if (this.passwordWarningDismissed()) {
      return false;
    }
    const check = this.passwordCheck;
    const password = this.registrationModel().password;
    if (!check?.hasValue()) {
      return false;
    }
    const result = check.value();
    return result?.password === password && result.compromised === true;
  });

  protected dismissPasswordWarning(): void {
    this.passwordWarningDismissed.set(true);
  }

  protected readonly registrationForm = form(
    this.registrationModel,
    (path) => {
      validateText(path.firstName, 1, 50);
      validateText(path.lastName, 1, 50);
      validateText(path.username, 4, 50);
      validateText(path.email, 5, 50);
      email(path.email, { message: 'Enter a valid email address.' });
      validateText(path.phoneNumber, 5, 30);
      validate(path.password, ({ value, valueOf }) => {
        const message = registrationPasswordError(
          value(),
          valueOf(path.username),
          valueOf(path.email),
        );
        return message ? { kind: 'passwordPolicy', message } : undefined;
      });
      validateAsync(path.password, {
        params: ({ value }) => value(),
        factory: (params) => {
          // Debounce inside the stream so editing cancels either the timer or the active request.
          const check = rxResource({
            params,
            stream: ({ params: password }) =>
              timer(400).pipe(
                switchMap(() => this.auth.checkPassword({ password })),
                map(({ compromised }) => ({ password, compromised })),
              ),
          });
          this.passwordCheck = check;
          return check;
        },
        // Breach results are advisory. Only the synchronous registration rules can reject input.
        onSuccess: () => undefined,
        onError: () => undefined,
      });
      required(path.repeatPassword, { message: 'Confirm your password.' });
      validate(path.repeatPassword, ({ value, valueOf }) =>
        value() && value() !== valueOf(path.password)
          ? { kind: 'passwordMismatch', message: 'Passwords do not match.' }
          : undefined,
      );
    },
    { submission: { action: () => this.submitRegistration(), ignoreValidators: 'pending' } },
  );

  private async submitLogin(): Promise<void> {
    this.errorMessage.set(null);
    const { email, password } = this.loginModel();

    try {
      await firstValueFrom(this.auth.login(email.trim(), password));
      this.loginForm.password().reset('');
      const requested = this.queryParams().get('redirect');
      const destination =
        requested?.startsWith('/') && !requested.startsWith('//') ? requested : '/notifications';
      await this.router.navigateByUrl(destination);
    } catch (error) {
      this.errorMessage.set(apiErrorMessage(error, 'Could not sign in. Try again.'));
    }
  }

  private async submitRegistration() {
    this.errorMessage.set(null);
    const value = this.registrationModel();
    const invitationCode = value.invitationCode.trim();

    try {
      await firstValueFrom(
        this.auth.register({
          username: value.username.trim(),
          first_name: value.firstName.trim(),
          last_name: value.lastName.trim(),
          email: value.email.trim(),
          phone_number: value.phoneNumber.trim(),
          ...(invitationCode ? { invitation_code: invitationCode } : {}),
          is_active: true,
          password: value.password,
        }),
      );
      this.registrationForm.invitationCode().reset('');
      this.registrationForm.password().reset('');
      this.registrationForm.repeatPassword().reset('');
      await this.router.navigate(['/login'], { queryParams: { registered: 'true' } });
      return;
    } catch (error) {
      const fields = this.registrationForm;
      const errors = apiFieldErrors(error, {
        username: fields.username,
        first_name: fields.firstName,
        last_name: fields.lastName,
        email: fields.email,
        phone_number: fields.phoneNumber,
        invitation_code: fields.invitationCode,
        password: fields.password,
      });
      if (errors.length > 0) {
        return errors;
      }
      this.errorMessage.set(apiErrorMessage(error, 'Could not create the account. Try again.'));
      return;
    }
  }
}
