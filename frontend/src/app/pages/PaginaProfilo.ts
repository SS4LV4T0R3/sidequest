import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AccountService } from '../AccountService';
import { SessioneUtente } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';
import { ElencoUtenti } from '../components/ElencoUtenti';
import { leggiCampo } from '../campiModulo';

@Component({
  selector: 'app-profilo',
  imports: [ElencoUtenti],
  template: `
    @if (sessione.utente(); as current) {
      <section class="card shadow-sm rounded-4 p-3 p-sm-4 scheda-account mx-auto" aria-labelledby="titolo-profilo">
        <h1 class="d-flex align-items-center gap-2 mb-3" id="titolo-profilo"><span class="riquadro-icona"><span class="icona icona-profilo" aria-hidden="true"></span></span> Il mio profilo</h1>
        <dl class="list-group list-group-flush bg-primary-subtle rounded-3 small px-3 mb-4">
          <div class="list-group-item bg-transparent px-0 d-flex flex-wrap justify-content-between gap-1">
            <dt>Email</dt><dd class="text-break mb-0">{{ current.email }}</dd>
          </div>
          <div class="list-group-item bg-transparent px-0 d-flex flex-wrap justify-content-between gap-1">
            <dt>Ruolo</dt><dd class="mb-0">{{ current.role === 'ADMIN' ? 'Amministratore' : 'Utente' }}</dd>
          </div>
          <div class="list-group-item bg-transparent px-0 d-flex flex-wrap justify-content-between gap-1">
            <dt>Punteggio</dt><dd class="mb-0">{{ current.score }}</dd>
          </div>
        </dl>
        <form #moduloProfilo (submit)="salvaProfilo($event, moduloProfilo)">
          <label class="form-label" for="profilo-nickname">Nickname</label>
          <input class="form-control mb-3" id="profilo-nickname" name="nickname" type="text" autocomplete="nickname" [value]="current.nickname" required>
          <label class="form-label" for="profilo-bio">Biografia <span class="small fw-normal text-body-secondary">(facoltativa)</span></label>
          <textarea class="form-control" id="profilo-bio" name="bio" [value]="current.bio ?? ''" rows="4" maxlength="1000" aria-describedby="aiuto-bio"></textarea>
          <div id="aiuto-bio" class="form-text">Massimo 500 caratteri.</div>
          <button class="btn btn-primary w-100 mt-4" type="submit" [disabled]="inCorso()"><span class="icona icona-conferma" aria-hidden="true"></span> {{ inCorso() ? 'Attendi…' : 'Salva modifiche' }}</button>
        </form>
        @if (current.role === 'ADMIN') {
          <button class="btn btn-outline-primary btn-sm align-self-start mt-3" type="button" aria-controls="account-registrati"
            [attr.aria-expanded]="mostraAccount()" (click)="alternaAccount()">
            <span class="icona icona-utenti" aria-hidden="true"></span> Account registrati
          </button>
        }
      </section>
      @if (current.role === 'ADMIN') {
        <div id="account-registrati" class="mt-3" [hidden]="!mostraAccount()">
          @if (elencoAttivato()) {
            <app-elenco-utenti />
          }
        </div>
      }
    }
  `
})
export class PaginaProfilo {
  private readonly accountService = inject(AccountService);
  protected readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly router = inject(Router);

  protected readonly inCorso = signal(false);
  protected readonly mostraAccount = signal(false);
  protected readonly elencoAttivato = signal(false);

  protected alternaAccount(): void {
    this.elencoAttivato.set(true);
    this.mostraAccount.update(aperto => !aperto);
  }

  protected salvaProfilo(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (this.inCorso() || !form.reportValidity()) return;

    const dati = new FormData(form);
    const nickname = leggiCampo(dati, 'nickname').trim();
    const bio = leggiCampo(dati, 'bio');

    if (!nickname) {
      this.messaggi.mostraErrore('Inserisci un nickname.');
      return;
    }
    if ([...bio].length > 500) {
      this.messaggi.mostraErrore('La biografia può contenere al massimo 500 caratteri.');
      return;
    }

    this.inCorso.set(true);
    this.messaggi.cancella();
    this.accountService.aggiornaProfilo(nickname, bio).subscribe({
      next: ({ user: utente }) => {
        this.sessione.impostaUtente(utente);
        this.inCorso.set(false);
        this.messaggi.mostraConferma('Profilo aggiornato.');
      },
      error: (error: HttpErrorResponse) => {
        this.inCorso.set(false);
        if (error.status === 401) {
          this.sessione.gestisciSessioneScaduta(this.router.url);
          return;
        }
        this.messaggi.mostraErroreHttp(error);
      }
    });
  }
}
