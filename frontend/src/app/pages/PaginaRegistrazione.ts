import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AccountService } from '../AccountService';
import { Messaggi } from '../Messaggi';
import { leggiCampo } from '../campiModulo';

@Component({
  selector: 'app-registrazione',
  imports: [RouterLink],
  template: `
    <section class="card shadow-sm rounded-4 p-3 p-sm-4 scheda-account mx-auto" aria-labelledby="titolo-registrazione">
      <h1 class="d-flex align-items-center gap-2 mb-3" id="titolo-registrazione"><span class="riquadro-icona"><span class="icona icona-registra" aria-hidden="true"></span></span> Crea il tuo account</h1>
      <p class="text-body-secondary">Registrati per iniziare a usare SideQuest.</p>
      <form #moduloRegistrazione (submit)="registrati($event, moduloRegistrazione)">
        <label class="form-label" for="registrazione-email">Email</label>
        <input class="form-control mb-3" id="registrazione-email" name="email" type="email" autocomplete="email" maxlength="254" required>
        <label class="form-label" for="registrazione-nickname">Nickname</label>
        <input class="form-control mb-3" id="registrazione-nickname" name="nickname" type="text" autocomplete="nickname" required>
        <label class="form-label" for="registrazione-password">Password</label>
        <input class="form-control" id="registrazione-password" name="password" type="password" autocomplete="new-password" required>
        <button class="btn btn-primary w-100 mt-4" type="submit" [disabled]="inCorso()"><span class="icona icona-registra" aria-hidden="true"></span> {{ inCorso() ? 'Attendi…' : 'Crea account' }}</button>
      </form>
      <p class="small text-body-secondary border-top pt-3 mt-4 mb-0">Hai già un account? <a routerLink="/accedi">Accedi</a></p>
    </section>
  `
})
export class PaginaRegistrazione {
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
    this.accountService.registrati(email, nickname, password).subscribe({
      next: () => {
        form.reset();
        this.inCorso.set(false);
        this.messaggi.mostraConferma('Account creato. Ora puoi accedere.');
        void this.router.navigate(['/accedi']);
      },
      error: (error: HttpErrorResponse) => {
        this.inCorso.set(false);
        this.messaggi.mostraErroreHttp(error);
      }
    });
  }
}
