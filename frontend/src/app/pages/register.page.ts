import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AccountService } from '../account.service';
import { FeedbackService } from '../feedback.service';

@Component({
  selector: 'app-register-page',
  imports: [RouterLink],
  template: `
    <section class="panel narrow" aria-labelledby="register-title">
      <h1 id="register-title">Crea il tuo account</h1>
      <p>Registrati per iniziare a usare SideQuest.</p>
      <form #registerForm (submit)="register($event, registerForm)">
        <label for="register-email">Email</label>
        <input id="register-email" name="email" type="email" autocomplete="email" maxlength="254" required>
        <label for="register-nickname">Nickname</label>
        <input id="register-nickname" name="nickname" type="text" autocomplete="nickname" maxlength="100" aria-describedby="nickname-help" required>
        <small id="nickname-help">Da 3 a 50 caratteri: lettere, numeri, punto, trattino e underscore.</small>
        <label for="register-role">Tipo di account</label>
        <select id="register-role" name="role" required>
          <option value="USER">Utente</option>
          <option value="ADMIN">Amministratore</option>
        </select>
        <label for="register-password">Password</label>
        <input id="register-password" name="password" type="password" autocomplete="new-password" maxlength="256" aria-describedby="password-help" required>
        <small id="password-help">Almeno 12 caratteri. Puoi usare una frase facile da ricordare.</small>
        <label for="register-confirmation">Ripeti la password</label>
        <input id="register-confirmation" name="confirmation" type="password" autocomplete="new-password" maxlength="256" required>
        <button class="primary" type="submit" [disabled]="busy()">{{ busy() ? 'Attendi…' : 'Crea account' }}</button>
      </form>
      <p class="form-footer">Hai già un account? <a class="text-link" routerLink="/accedi">Accedi</a></p>
    </section>
  `
})
export class RegisterPage {
  private readonly accounts = inject(AccountService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);

  protected register(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (this.busy() || !form.reportValidity()) return;

    const values = new FormData(form);
    const email = String(values.get('email') ?? '');
    const nickname = String(values.get('nickname') ?? '').trim();
    const role = String(values.get('role') ?? 'USER');
    const password = String(values.get('password') ?? '');
    const confirmation = String(values.get('confirmation') ?? '');

    if (!/^[\p{L}\p{N}._-]{3,50}$/u.test(nickname)) {
      this.feedback.showError('Il nickname deve contenere da 3 a 50 lettere, numeri, punti, trattini o underscore.');
      return;
    }
    const passwordLength = [...password].length;
    if (passwordLength < 12 || passwordLength > 128) {
      this.feedback.showError('La password deve contenere da 12 a 128 caratteri.');
      return;
    }
    if (password !== confirmation) {
      this.feedback.showError('Le password non coincidono.');
      return;
    }

    this.busy.set(true);
    this.feedback.clear();
    this.accounts.register(email, nickname, password, role).subscribe({
      next: () => {
        form.reset();
        this.busy.set(false);
        this.feedback.showSuccess('Account creato. Ora puoi accedere.');
        void this.router.navigate(['/accedi']);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.feedback.showHttpError(error);
      }
    });
  }
}
