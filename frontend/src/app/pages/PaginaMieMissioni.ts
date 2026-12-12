import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { SessioneUtente } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';
import { DettaglioMissione, FiltroStato, MissioniService } from '../MissioniService';

@Component({
  selector: 'app-mie-missioni',
  imports: [RouterLink],
  template: `
    <section class="card shadow-sm rounded-4 p-3 p-sm-4" aria-labelledby="titolo-mie-missioni">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <h1 class="d-flex align-items-center gap-2 mb-3" id="titolo-mie-missioni"><span class="riquadro-icona"><span class="icona icona-elenco" aria-hidden="true"></span></span> Le mie missioni</h1>
          <p class="text-body-secondary mb-0">Gestisci le tue bozze, pubblica le missioni pronte o archivia quelle non più disponibili.</p>
        </div>
        <a class="btn btn-primary" routerLink="/missioni/nuova"><span class="icona icona-aggiungi" aria-hidden="true"></span> Nuova missione</a>
      </div>

      <div class="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Filtra per stato">
        @for (opzione of opzioniStato; track opzione.value) {
          <button
            class="btn btn-outline-primary btn-sm"
            type="button"
            [class.active]="filtroStato() === opzione.value"
            [attr.aria-pressed]="filtroStato() === opzione.value"
            [disabled]="inCorso() || caricamento()"
            (click)="selezionaStato(opzione.value)"
          >
            {{ opzione.label }}
          </button>
        }
      </div>

      <div class="table-responsive border rounded-3">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-primary">
            <tr>
              <th scope="col">Titolo</th>
              <th scope="col">Categoria</th>
              <th scope="col">Modalità</th>
              <th scope="col">Obiettivi</th>
              <th scope="col">Stato</th>
              <th scope="col">Azioni</th>
            </tr>
          </thead>
          <tbody>
            @for (missione of missioni(); track missione.id) {
              <tr>
                <td><a class="fw-semibold" [routerLink]="['/missioni', missione.id]">{{ missione.title }}</a></td>
                <td>{{ missione.category }}</td>
                <td>
                  @if (missione.mode === 'SEGRETA_A_TEMPO') {
                    Segreta ({{ missione.durationMinutes }} min)
                  } @else {
                    Ordinaria
                  }
                </td>
                <td>{{ missione.objectivesCount }}</td>
                <td>
                  @if (missione.status === 'BOZZA') {
                    Bozza
                  } @else if (missione.status === 'PUBBLICATA') {
                    Pubblicata
                  } @else {
                    Archiviata
                  }
                </td>
                <td>
                  <div class="d-flex flex-wrap gap-2">
                    <a class="btn btn-outline-primary btn-sm" [routerLink]="['/missioni', missione.id]">Dettaglio</a>
                    @if (missione.canEdit) {
                      <a class="btn btn-outline-primary btn-sm" [routerLink]="['/missioni', missione.id, 'modifica']"><span class="icona icona-modifica" aria-hidden="true"></span> Modifica</a>
                    }
                    @if (missione.status === 'BOZZA') {
                      <button type="button" class="btn btn-outline-primary btn-sm" [disabled]="inCorso()" (click)="pubblica(missione)">Pubblica</button>
                    }
                    @if (missione.status === 'PUBBLICATA') {
                      <button type="button" class="btn btn-outline-primary btn-sm" [disabled]="inCorso()" (click)="archivia(missione)">Archivia</button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6">{{ caricamento() ? 'Caricamento missioni…' : 'Non hai ancora missioni in questa categoria.' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `
})
export class PaginaMieMissioni implements OnInit {
  private readonly missioniService = inject(MissioniService);
  private readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly router = inject(Router);

  protected readonly missioni = signal<DettaglioMissione[]>([]);
  protected readonly filtroStato = signal<FiltroStato>('TUTTE');
  protected readonly caricamento = signal(false);
  protected readonly inCorso = signal(false);

  protected readonly opzioniStato = [
    { value: 'TUTTE', label: 'Tutte' },
    { value: 'BOZZA', label: 'Bozze' },
    { value: 'PUBBLICATA', label: 'Pubblicate' },
    { value: 'ARCHIVIATA', label: 'Archiviate' }
  ] as const;

  ngOnInit(): void {
    this.caricaMissioni();
  }

  protected selezionaStato(stato: FiltroStato): void {
    this.messaggi.cancella();
    this.filtroStato.set(stato);
    this.caricaMissioni();
  }

  protected pubblica(missione: DettaglioMissione): void {
    if (this.inCorso()) return;
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.missioniService.pubblica(missione.id).subscribe({
      next: ({ quest: aggiornata }) => {
        this.inCorso.set(false);
        this.messaggi.mostraConferma(`Missione "${aggiornata.title}" pubblicata con successo.`);
        this.caricaMissioni();
      },
      error: (error: HttpErrorResponse) => this.gestisciErrore(error)
    });
  }

  protected archivia(missione: DettaglioMissione): void {
    if (this.inCorso()) return;
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.missioniService.archivia(missione.id).subscribe({
      next: ({ quest: aggiornata }) => {
        this.inCorso.set(false);
        this.messaggi.mostraConferma(`Missione "${aggiornata.title}" archiviata e resa non disponibile.`);
        this.caricaMissioni();
      },
      error: (error: HttpErrorResponse) => this.gestisciErrore(error)
    });
  }

  private caricaMissioni(): void {
    this.caricamento.set(true);
    this.missioniService.elencaMie(this.filtroStato()).subscribe({
      next: (risultato) => {
        this.missioni.set(risultato.quests);
        this.caricamento.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.caricamento.set(false);
        this.gestisciErrore(error);
      }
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
