import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AccountService } from '../account.service';
import { AuthStateService } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';

@Component({
  selector: 'app-profile-page',
  imports: [RouterLink],
  template: `
    @if (auth.user(); as current) {
      <section class="panel narrow" aria-labelledby="profile-title">
        <h1 id="profile-title">Il mio profilo</h1>
        <dl class="details">
          <div><dt>Email</dt><dd>{{ current.email }}</dd></div>
          <div><dt>Ruolo</dt><dd>{{ current.role === 'ADMIN' ? 'Amministratore' : 'Utente' }}</dd></div>
          <div><dt>Punteggio</dt><dd>{{ current.score }}</dd></div>
        </dl>
        <form #profileForm (submit)="saveProfile($event, profileForm)">
          <label for="profile-nickname">Nickname</label>
          <input id="profile-nickname" name="nickname" type="text" autocomplete="nickname" [value]="current.nickname" maxlength="100" required>
          <label for="profile-bio">Biografia <span class="optional">(facoltativa)</span></label>
          <textarea id="profile-bio" name="bio" [value]="current.bio ?? ''" rows="4" maxlength="1000" aria-describedby="bio-help"></textarea>
          <small id="bio-help">Massimo 500 caratteri.</small>
          <button class="primary" type="submit" [disabled]="busy()">{{ busy() ? 'Attendi…' : 'Salva modifiche' }}</button>
        </form>
        <div class="inline-actions spaced-top">
          <a class="button-link" routerLink="/missioni/mie">Le mie missioni</a>
          <a class="button-link" routerLink="/missioni/nuova">Nuova missione</a>
        </div>
      </section>
    }
  `
})
export class ProfilePage {
  private readonly accounts = inject(AccountService);
  protected readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);

  protected saveProfile(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (this.busy() || !form.reportValidity()) return;

    const values = new FormData(form);
    const nickname = String(values.get('nickname') ?? '').trim();
    const bio = String(values.get('bio') ?? '');

    if (!/^[\p{L}\p{N}._-]{3,50}$/u.test(nickname)) {
      this.feedback.showError('Il nickname deve contenere da 3 a 50 lettere, numeri, punti, trattini o underscore.');
      return;
    }
    if ([...bio].length > 500) {
      this.feedback.showError('La biografia può contenere al massimo 500 caratteri.');
      return;
    }

    this.busy.set(true);
    this.feedback.clear();
    this.accounts.updateProfile(nickname, bio).subscribe({
      next: ({ user }) => {
        this.auth.setUser(user);
        this.busy.set(false);
        this.feedback.showSuccess('Profilo aggiornato.');
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        if (error.status === 401) {
          this.auth.handleSessionExpired(this.router.url);
          return;
        }
        this.feedback.showHttpError(error);
      }
    });
  }
}
