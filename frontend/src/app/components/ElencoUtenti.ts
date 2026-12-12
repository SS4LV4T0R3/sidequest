import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AccountService, ProfiloUtente } from '../AccountService';
import { SessioneUtente } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';

@Component({
  selector: 'app-elenco-utenti',
  template: `
    <section class="card shadow-sm rounded-4 p-3 p-sm-4" aria-labelledby="titolo-utenti">
      <h2 class="h5 mb-3" id="titolo-utenti">Utenti e amministratori</h2>
      <p class="text-body-secondary">{{ totale() }} account registrati, inclusi gli amministratori. Disattivando un utente, le sue sessioni vengono chiuse.</p>
      <div class="table-responsive border rounded-3">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-primary">
            <tr>
              <th scope="col">Nickname</th>
              <th scope="col">Email</th>
              <th scope="col">Ruolo</th>
              <th scope="col">Stato</th>
              <th scope="col">Azione</th>
            </tr>
          </thead>
          <tbody>
            @for (item of utenti(); track item.id) {
              <tr>
                <td>{{ item.nickname }}</td>
                <td class="text-break">{{ item.email }}</td>
                <td>{{ item.role === 'ADMIN' ? 'Amministratore' : 'Utente' }}</td>
                <td>
                  <span class="badge rounded-pill" [class.text-bg-primary]="item.isActive"
                    [class.text-bg-secondary]="!item.isActive">{{ item.isActive ? 'Attivo' : 'Disattivato' }}</span>
                </td>
                <td>
                  @if (item.role === 'USER') {
                    <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="inCorso()" (click)="cambiaStato(item)">
                      {{ item.isActive ? 'Disattiva' : 'Riattiva' }}
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5">{{ inCorso() ? 'Caricamento account…' : 'Nessun account da mostrare.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <nav class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3" aria-label="Pagine utenti">
        <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="inCorso() || pagina() <= 1" (click)="caricaUtenti(pagina() - 1)"><span class="icona icona-indietro" aria-hidden="true"></span> Precedente</button>
        <span class="small text-body-secondary">Pagina {{ pagina() }}</span>
        <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="inCorso() || pagina() * 10 >= totale()" (click)="caricaUtenti(pagina() + 1)">Successiva <span class="icona icona-avanti" aria-hidden="true"></span></button>
      </nav>
    </section>
  `
})
export class ElencoUtenti implements OnInit {
  private readonly accountService = inject(AccountService);
  private readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly router = inject(Router);

  protected readonly utenti = signal<ProfiloUtente[]>([]);
  protected readonly pagina = signal(1);
  protected readonly totale = signal(0);
  protected readonly inCorso = signal(false);

  ngOnInit(): void {
    this.caricaUtenti(1);
  }

  protected caricaUtenti(page: number): void {
    this.inCorso.set(true);
    this.accountService.elencaUtenti(page).subscribe({
      next: (risultato) => {
        this.utenti.set(risultato.users);
        this.totale.set(risultato.total);
        this.pagina.set(risultato.page);
        this.inCorso.set(false);
      },
      error: (error: HttpErrorResponse) => this.gestisciErrore(error)
    });
  }

  protected cambiaStato(utente: ProfiloUtente): void {
    if (this.inCorso()) return;
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.accountService.cambiaStato(utente.id, !utente.isActive).subscribe({
      next: ({ user: aggiornato }) => {
        this.utenti.update((list) => list.map((item) => item.id === aggiornato.id ? aggiornato : item));
        this.inCorso.set(false);
        this.messaggi.mostraConferma(`Stato di ${aggiornato.nickname} aggiornato.`);
      },
      error: (error: HttpErrorResponse) => this.gestisciErrore(error)
    });
  }

  private gestisciErrore(error: HttpErrorResponse): void {
    this.inCorso.set(false);
    if (error.status === 401) {
      this.sessione.gestisciSessioneScaduta(this.router.url);
      return;
    }
    this.messaggi.mostraErroreHttp(error);
  }
}
