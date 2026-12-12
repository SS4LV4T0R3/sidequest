import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountService } from '../AccountService';
import { SessioneUtente, controllaDestinazione } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';
import { leggiCampo } from '../campiModulo';

@Component({
  selector: 'app-accesso',
  imports: [RouterLink],
  template: `
    <section class="card shadow-sm rounded-4 p-3 p-sm-4 scheda-account mx-auto" aria-labelledby="titolo-accesso">
      <h1 class="d-flex align-items-center gap-2 mb-3" id="titolo-accesso"><span class="riquadro-icona"><span class="icona icona-entra" aria-hidden="true"></span></span> Accedi a SideQuest</h1>
      <p class="text-body-secondary">Inserisci le credenziali del tuo account.</p>
      <form #moduloAccesso (submit)="accedi($event, moduloAccesso)">
        <label class="form-label" for="accesso-email">Email</label>
        <input class="form-control mb-3" id="accesso-email" name="email" type="email" autocomplete="username" maxlength="254" required>
        <label class="form-label" for="accesso-password">Password</label>
        <input class="form-control" id="accesso-password" name="password" type="password" autocomplete="current-password" required>
        <button class="btn btn-primary w-100 mt-4" type="submit" [disabled]="inCorso()"><span class="icona icona-entra" aria-hidden="true"></span> {{ inCorso() ? 'Attendi…' : 'Accedi' }}</button>
      </form>
      <p class="small text-body-secondary border-top pt-3 mt-4 mb-0">Non hai un account? <a routerLink="/registrati">Registrati</a></p>
    </section>
  `
})
export class PaginaAccesso {
  private readonly accountService = inject(AccountService);
  private readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly inCorso = signal(false);

  protected accedi(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (this.inCorso() || !form.reportValidity()) return;
    const dati = new FormData(form);
    const email = leggiCampo(dati, 'email');
    const password = leggiCampo(dati, 'password');
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.accountService.accedi(email, password).subscribe({
      next: ({ user: utente }) => {
        form.reset();
        this.inCorso.set(false);
        this.sessione.impostaUtente(utente);
        const target = controllaDestinazione(this.route.snapshot.queryParamMap.get('returnUrl'), '/profilo');
        void this.router.navigateByUrl(target);
      },
      error: (error: HttpErrorResponse) => {
        this.inCorso.set(false);
        this.messaggi.mostraErroreHttp(error);
      }
    });
  }
}
