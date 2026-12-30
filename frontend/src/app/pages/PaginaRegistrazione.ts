import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AccountService } from '../AccountService';
import { Messaggi } from '../Messaggi';
import { leggiCampo } from '../campiModulo';

@Component({
  selector: 'app-registrazione',
  imports: [RouterLink],
  template: `
    <section class="card shadow-sm scheda-account mx-auto" aria-labelledby="titolo-registrazione">
      <h1 class="mb-4" id="titolo-registrazione">Crea il tuo account</h1>
      <form #moduloRegistrazione (submit)="registrati($event, moduloRegistrazione)">
        <label class="form-label" for="registrazione-email">Email</label>
        <input class="form-control mb-3" id="registrazione-email" name="email" type="email" autocomplete="email" maxlength="254" required>
        <label class="form-label" for="registrazione-nickname">Nickname</label>
        <input class="form-control mb-3" id="registrazione-nickname" name="nickname" type="text" autocomplete="nickname" required>
        <label class="form-label" for="registrazione-password">Password</label>
        <input class="form-control" id="registrazione-password" name="password" type="password" autocomplete="new-password" required>
        <button class="btn btn-primary w-100 mt-4" type="submit" [disabled]="inCorso()"><span class="icona icona-registra" aria-hidden="true"></span> {{ inCorso() ? 'Attendi…' : 'Crea account' }}</button>
      </form>
      <p class="text-center small text-body-secondary mt-4 mb-0">Hai già un account? <a routerLink="/accedi" queryParamsHandling="preserve">Accedi</a></p>
    </section>
  `
})
export class PaginaRegistrazione {
  private readonly destroyRef = inject(DestroyRef);
  private readonly accountService = inject(AccountService);
  private readonly messaggi = inject(Messaggi);
  private readonly router = inject(Router);

  protected readonly inCorso = signal(false);

  protected registrati(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (this.inCorso() || !form.reportValidity()) return;

    const dati = new FormData(form);
    const email = leggiCampo(dati, 'email');
    const nickname = leggiCampo(dati, 'nickname').trim();
    const password = leggiCampo(dati, 'password');
    if (!nickname) {
      this.messaggi.mostraErrore('Inserisci un nickname.');
      return;
    }

    this.inCorso.set(true);
    this.messaggi.cancella();
    this.accountService.registrati(email, nickname, password).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        form.reset();
        this.inCorso.set(false);
        void this.router.navigate(['/accedi'], { queryParamsHandling: 'preserve' }).then(() => {
          this.messaggi.mostraConferma('Account creato. Ora puoi accedere.');
        });
      },
      error: (error: HttpErrorResponse) => {
        this.inCorso.set(false);
        this.messaggi.mostraErroreHttp(error);
      }
    });
  }
}
