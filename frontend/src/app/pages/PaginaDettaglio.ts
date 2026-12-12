import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { fromEvent, type Observable, type Subscription } from 'rxjs';
import { SessioneUtente } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';
import { DettaglioMissione, MissioniService } from '../MissioniService';

@Component({
  selector: 'app-dettaglio-missione',
  imports: [RouterLink],
  styleUrl: './PaginaDettaglio.css',
  template: `
    <article class="dettaglio-missione mx-auto" aria-label="Dettaglio missione">
      <div class="small mb-3">
        <a routerLink="/missioni" class="d-inline-flex align-items-center gap-1"><span class="icona icona-indietro" aria-hidden="true"></span> Torna alle missioni</a>
      </div>

      @if (caricamento()) {
        <p class="card text-body-secondary p-3">Caricamento dettaglio missione…</p>
      } @else if (missione(); as dettaglio) {
        <header class="card testata-missione p-3 p-sm-4">
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-3">
            <h1 class="mb-0" id="titolo-dettaglio">{{ dettaglio.title }}</h1>
            @if (autore()) {
              <div class="d-flex flex-wrap gap-2">
                @if (dettaglio.canEdit) {
                  <a class="btn btn-outline-primary btn-sm" [routerLink]="['/missioni', dettaglio.id, 'modifica']"><span class="icona icona-modifica" aria-hidden="true"></span> Modifica</a>
                }
                @if (dettaglio.status === 'BOZZA') {
                  <button class="btn btn-primary btn-sm" type="button" [disabled]="inCorso()" (click)="pubblica(dettaglio)">
                    <span class="icona icona-conferma" aria-hidden="true"></span> {{ inCorso() ? 'Attendi…' : 'Pubblica missione' }}
                  </button>
                }
                @if (dettaglio.status === 'PUBBLICATA') {
                  <button class="btn btn-outline-secondary btn-sm" type="button" [disabled]="inCorso()" (click)="archivia(dettaglio)">
                    {{ inCorso() ? 'Attendi…' : 'Archivia missione' }}
                  </button>
                }
              </div>
            }
          </div>
          <div class="informazioni-missione small d-flex flex-wrap mt-3">
            <span class="fw-semibold text-primary-emphasis text-break">{{ dettaglio.category }}</span>
            <span class="text-body-secondary">
              @if (dettaglio.mode === 'SEGRETA_A_TEMPO') {
                <span class="icona icona-orologio" aria-hidden="true"></span> Segreta a tempo · {{ dettaglio.durationMinutes }} min
              } @else {
                Ordinaria
              }
            </span>
            @if (dettaglio.status === 'BOZZA') {
              <span class="text-warning-emphasis">Bozza privata</span>
            } @else if (dettaglio.availability === 'DISPONIBILE') {
              <span class="text-primary-emphasis">Disponibile</span>
            } @else {
              <span class="text-body-secondary">Non disponibile</span>
            }
          </div>
          <p class="presentazione text-body-secondary mt-3 mb-0">{{ dettaglio.summary }}</p>
        </header>

        <div class="griglia-missione gap-3 gap-lg-4 mt-3 mt-lg-4" [class.missione-in-corso]="testoTimer() !== null">
          <div class="colonna-missione gap-3">
            <section class="card scheda-dati px-3 px-sm-4 py-1" aria-label="Dati della missione">
              <dl class="dati-missione small mb-0">
                <div><dt>Autore</dt><dd>{{ dettaglio.author.nickname }}</dd></div>
                <div><dt>Punteggio previsto</dt><dd>{{ dettaglio.points }} punti</dd></div>
                @if (dettaglio.locationName) {
                  <div><dt>Luogo</dt><dd>{{ dettaglio.locationName }}</dd></div>
                }
                @if (dettaglio.latitude !== null && dettaglio.longitude !== null) {
                  <div><dt>Coordinate</dt><dd>{{ dettaglio.latitude }}, {{ dettaglio.longitude }}</dd></div>
                }
                @if (dettaglio.participationConditions) {
                  <div class="condizioni"><dt>Condizioni di partecipazione</dt><dd>{{ dettaglio.participationConditions }}</dd></div>
                }
              </dl>
            </section>

            @if (dettaglio.participation; as partecipazione) {
              @if (scaduta()) {
                <p class="alert alert-warning order-first mb-0" role="status">Tempo scaduto.</p>
              } @else if (verificaScadenza()) {
                <p class="alert alert-primary order-first mb-0" role="status">Verifica della scadenza…</p>
              } @else if (testoTimer(); as label) {
                <div class="conto-rovescia d-grid order-first gap-2 p-3 p-md-4 rounded-3" [class.tempo-breve]="(secondiRimasti() ?? 0) <= 30">
                  <span class="d-flex align-items-center gap-2 fw-semibold" id="etichetta-timer"><span class="icona icona-orologio" aria-hidden="true"></span> Tempo rimanente</span>
                  <strong role="timer" aria-labelledby="etichetta-timer">{{ label }}</strong>
                  <progress aria-hidden="true" [value]="secondiRimasti() ?? 0"
                    [max]="(dettaglio.durationMinutes ?? 1) * 60"></progress>
                </div>
              } @else if (partecipazione.status === 'IN_CORSO' && partecipazione.expiresAt === null) {
                <p class="alert alert-primary order-first mb-0">Missione accettata.</p>
              } @else if (partecipazione.status === 'COMPLETATA') {
                <p class="alert alert-primary order-first mb-0">Missione completata.</p>
              } @else if (partecipazione.status === 'ABBANDONATA') {
                <p class="alert alert-primary order-first mb-0">Missione abbandonata.</p>
              }
            } @else if (dettaglio.status === 'PUBBLICATA' && !autore() && !sessione.verificaInCorso()) {
              @if (sessione.utente()) {
                <button type="button" class="btn btn-primary w-100" [disabled]="inCorso()" (click)="accetta(dettaglio)">
                  <span class="icona icona-conferma" aria-hidden="true"></span> {{ inCorso() ? 'Attendi…' : 'Accetta missione' }}
                </button>
              } @else {
                <a class="btn btn-primary w-100" routerLink="/accedi"
                  [queryParams]="{ returnUrl: '/missioni/' + dettaglio.id }"><span class="icona icona-entra" aria-hidden="true"></span> Accedi per accettare</a>
              }
            }
          </div>

          <section class="card p-3 p-sm-4" aria-labelledby="titolo-obiettivi">
            <h2 class="h5 d-flex align-items-center gap-2 mb-3" id="titolo-obiettivi"><span class="icona icona-elenco" aria-hidden="true"></span> Obiettivi ({{ dettaglio.objectivesCount }})</h2>
            @if (scaduta()) {
              <p class="text-body-secondary mb-0">Gli obiettivi ora sono chiusi.</p>
            } @else if (verificaScadenza()) {
              <p class="text-body-secondary mb-0">Obiettivi sospesi durante la verifica.</p>
            } @else if (dettaglio.objectivesHidden) {
              <p class="nota-obiettivi text-body-secondary mb-0">
                @if (dettaglio.status === 'PUBBLICATA') {
                  Accetta la missione per vedere gli obiettivi. Il timer parte all’accettazione.
                } @else {
                  Gli obiettivi sono riservati ai partecipanti.
                }
              </p>
            } @else if (dettaglio.objectives.length > 0) {
              <ol class="elenco-obiettivi ps-4 mb-0">
                @for (obiettivo of dettaglio.objectives; track obiettivo.id) {
                  <li class="text-break">
                    <strong class="d-block mb-1">{{ obiettivo.title }}</strong>
                    <p class="text-body-secondary mb-0">{{ obiettivo.description }}</p>
                  </li>
                }
              </ol>
            } @else {
              <p class="text-body-secondary mb-0">Nessun obiettivo aggiunto finora. Aggiungine almeno uno prima di pubblicare la missione.</p>
            }

            @if (autore() && dettaglio.canEdit === false) {
              <p class="nota-obiettivi text-body-secondary mt-3 mb-0">
                @if (dettaglio.status === 'ARCHIVIATA') {
                  Questa missione è archiviata e non può più essere modificata.
                } @else {
                  Questa missione ha già partecipanti attivi o registrati e non può più essere modificata.
                }
              </p>
            }
          </section>
        </div>
      } @else {
        <p class="card text-body-secondary p-3">Missione non trovata o non accessibile.</p>
      }
    </article>
  `
})
export class PaginaDettaglio implements OnInit {
  private readonly missioniService = inject(MissioniService);
  protected readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private richiestaDettaglio?: Subscription;
  private richiestaModifica?: Subscription;
  private readonly scadenza = signal<number | null>(null);

  protected readonly missione = signal<DettaglioMissione | null>(null);
  protected readonly caricamento = signal(true);
  protected readonly inCorso = signal(false);
  protected readonly secondiRimasti = signal<number | null>(null);
  protected readonly scaduta = computed(() => this.missione()?.participation?.status === 'SCADUTA');
  protected readonly verificaScadenza = computed(() => this.secondiRimasti() === 0);
  protected readonly testoTimer = computed(() => {
    const totale = this.secondiRimasti();
    if (!totale) return null;

    const ore = Math.floor(totale / 3600);
    const minuti = Math.floor(totale / 60) % 60;
    const secondi = totale % 60;
    const tempo = String(minuti).padStart(2, '0') + ':' + String(secondi).padStart(2, '0');
    if (ore === 0) return tempo;
    return ore + ':' + tempo;
  });

  protected readonly autore = computed(() => {
    const utente = this.sessione.utente();
    const dettaglio = this.missione();
    return utente !== null && dettaglio !== null && utente.id === dettaglio.authorId;
  });

  constructor() {
    effect((onCleanup) => {
      const dettaglio = this.missione();
      const scadenza = this.scadenza();
      if (!dettaglio || scadenza === null) return;

      let timeout: number;
      const tick = () => {
        const millisecondiRimasti = scadenza - performance.now();
        this.aggiornaTempo(millisecondiRimasti);
        if (millisecondiRimasti > 0) {
          const attesa = Math.min(250, Math.ceil(millisecondiRimasti));
          timeout = window.setTimeout(tick, attesa);
        } else {
          timeout = window.setTimeout(() => this.caricaMissione(dettaglio.id, true), 250);
        }
      };
      tick();
      onCleanup(() => window.clearTimeout(timeout));
    });
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const id = Number(params.get('id'));
        this.richiestaDettaglio?.unsubscribe();
        this.richiestaModifica?.unsubscribe();
        this.svuotaMissione();
        this.inCorso.set(false);
        if (!Number.isSafeInteger(id) || id < 1) {
          this.caricamento.set(false);
          return;
        }
        this.caricaMissione(id);
      });

    fromEvent(document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const dettaglio = this.missione();
        const partecipazione = dettaglio?.participation;
        if (document.visibilityState === 'visible' && dettaglio && partecipazione?.status === 'IN_CORSO' &&
            partecipazione.expiresAt !== null) {
          this.scadenza.set(null);
          this.aggiornaTempo(0);
          this.caricaMissione(dettaglio.id, true);
        }
      });
  }

  protected accetta(dettaglio: DettaglioMissione): void {
    this.modificaMissione(this.missioniService.accetta(dettaglio.id), 'Missione accettata.');
  }

  protected pubblica(dettaglio: DettaglioMissione): void {
    this.modificaMissione(this.missioniService.pubblica(dettaglio.id), 'Missione pubblicata con successo.');
  }

  protected archivia(dettaglio: DettaglioMissione): void {
    this.modificaMissione(this.missioniService.archivia(dettaglio.id), 'Missione archiviata e resa non disponibile.');
  }

  private mostraMissione(missione: DettaglioMissione, istanteRichiesta: number): void {
    const partecipazione = missione.participation;
    let scadenza: number | null = null;
    if (partecipazione?.status === 'IN_CORSO' && partecipazione.expiresAt) {
      // La latenza non deve allungare il timer.
      const durataResidua = Date.parse(partecipazione.expiresAt) - Date.parse(partecipazione.serverNow);
      scadenza = istanteRichiesta + durataResidua;
    }
    this.scadenza.set(scadenza);
    this.aggiornaTempo(scadenza === null ? null : scadenza - performance.now());
    this.missione.set(missione);
  }

  private aggiornaTempo(millisecondiRimasti: number | null): void {
    if (millisecondiRimasti === null) {
      this.secondiRimasti.set(null);
      return;
    }
    const secondi = Math.ceil(millisecondiRimasti / 1000);
    this.secondiRimasti.set(Math.max(0, secondi));
  }

  private svuotaMissione(): void {
    this.scadenza.set(null);
    this.secondiRimasti.set(null);
    this.missione.set(null);
  }

  private modificaMissione(request: Observable<{ quest: DettaglioMissione }>, message: string): void {
    if (this.inCorso()) return;
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.richiestaDettaglio?.unsubscribe();
    const istanteRichiesta = performance.now();
    this.richiestaModifica = request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: missione }) => {
        this.mostraMissione(missione, istanteRichiesta);
        this.inCorso.set(false);
        this.messaggi.mostraConferma(message);
      },
      error: (error: HttpErrorResponse) => this.gestisciErroreModifica(error)
    });
  }

  private caricaMissione(id: number, silenziosa = false): void {
    this.richiestaDettaglio?.unsubscribe();
    this.caricamento.set(!silenziosa);
    const istanteRichiesta = performance.now();
    this.richiestaDettaglio = this.missioniService.trova(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: missione }) => {
        this.mostraMissione(missione, istanteRichiesta);
        this.caricamento.set(false);
      },
      error: (error: HttpErrorResponse) => {
        if (!silenziosa || error.status === 404) this.svuotaMissione();
        this.caricamento.set(false);
        if (error.status !== 404) {
          this.messaggi.mostraErroreHttp(error);
        }
      }
    });
  }

  private gestisciErroreModifica(error: HttpErrorResponse): void {
    this.inCorso.set(false);
    if (error.status === 401) {
      this.sessione.gestisciSessioneScaduta(this.router.url);
      return;
    }
    this.messaggi.mostraErroreHttp(error);
  }
}
