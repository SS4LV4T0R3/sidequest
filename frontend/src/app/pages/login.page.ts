import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountService } from '../account.service';
import { AuthStateService, sanitizeReturnUrl } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';

@Component({
  selector: 'app-login-page',
  imports: [RouterLink],
  template: `
    <section class="panel narrow" aria-labelledby="login-title">
      <h1 id="login-title">Accedi a SideQuest</h1>
      <p>Inserisci le credenziali del tuo account.</p>
      <form #loginForm (submit)="login($event, loginForm)">
        <label for="login-email">Email</label>
        <input id="login-email" name="email" type="email" autocomplete="username" maxlength="254" required>
        <label for="login-password">Password</label>
        <input id="login-password" name="password" type="password" autocomplete="current-password" maxlength="256" required>
        <button class="primary" type="submit" [disabled]="busy()">{{ busy() ? 'Attendi…' : 'Accedi' }}</button>
      </form>
      <p class="form-footer">Non hai un account? <a class="text-link" routerLink="/registrati">Registrati</a></p>
    </section>
  `
})
export class LoginPage {
  private readonly accounts = inject(AccountService);
  private readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly busy = signal(false);

  protected login(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (this.busy() || !form.reportValidity()) return;
    const values = new FormData(form);
    const password = String(values.get('password') ?? '');
    if ([...password].length < 1 || [...password].length > 128) {
      this.feedback.showError('La password deve contenere da 1 a 128 caratteri.');
      return;
    }

    this.busy.set(true);
    this.feedback.clear();
    this.accounts.login(String(values.get('email') ?? ''), password).subscribe({
      next: ({ user }) => {
        form.reset();
        this.busy.set(false);
        this.auth.setUser(user);
        const target = sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), '/profilo');
        void this.router.navigateByUrl(target);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.feedback.showHttpError(error);
      }
    });
  }
}
