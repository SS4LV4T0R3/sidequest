import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { fromEvent, type Observable, type Subscription } from 'rxjs';
import { SessioneUtente } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';
import { DettaglioMissione, MissioniService, haCoordinate, leggiInteroPositivo } from '../MissioniService';

@Component({
  selector: 'app-dettaglio-missione',
  imports: [RouterLink],
  styleUrl: './PaginaDettaglio.css',
  templateUrl: './PaginaDettaglio.html'
})
export class PaginaDettaglio implements OnInit {
  private readonly missioniService = inject(MissioniService);
  protected readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private richiestaDettaglio?: Subscription;
  private richiestaModifica?: Subscription;
  private readonly scadenza = signal<number | null>(null);

  protected readonly missione = signal<DettaglioMissione | null>(null);
  protected readonly haCoordinate = haCoordinate;
  protected readonly caricamento = signal(true);
  protected readonly erroreCaricamento = signal('');
  protected readonly inCorso = signal(false);
  protected readonly secondiRimasti = signal<number | null>(null);
  protected readonly verificaFallita = signal(false);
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

  protected readonly mostraAccettazione = computed(() =>
    this.missione()?.status === 'PUBBLICATA' && !this.autore() && !this.sessione.verificaInCorso()
  );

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
        const id = leggiInteroPositivo(params.get('id'));
        this.richiestaDettaglio?.unsubscribe();
        this.richiestaModifica?.unsubscribe();
        this.svuotaMissione();
        this.inCorso.set(false);
        if (id === null) {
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
          this.caricaMissione(dettaglio.id, true);
        }
      });

    fromEvent(window, 'online')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.riprovaVerifica());
  }

  protected riprovaVerifica(): void {
    const dettaglio = this.missione();
    if (dettaglio && this.verificaFallita()) {
      this.caricaMissione(dettaglio.id, true);
    }
  }

  protected riprova(): void {
    const id = leggiInteroPositivo(this.route.snapshot.paramMap.get('id'));
    if (id !== null) this.caricaMissione(id);
  }

  protected accetta(dettaglio: DettaglioMissione): void {
    this.modificaMissione(this.missioniService.accetta(dettaglio.id));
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
    this.erroreCaricamento.set('');
    this.verificaFallita.set(false);
    this.scadenza.set(null);
    this.secondiRimasti.set(null);
    this.missione.set(null);
  }

  private modificaMissione(request: Observable<{ quest: DettaglioMissione }>, conferma?: string): void {
    if (this.inCorso()) return;
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.richiestaDettaglio?.unsubscribe();
    const istanteRichiesta = performance.now();
    this.richiestaModifica = request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: missione }) => {
        this.mostraMissione(missione, istanteRichiesta);
        this.inCorso.set(false);
        if (conferma) this.messaggi.mostraConferma(conferma);
      },
      error: (error: HttpErrorResponse) => this.gestisciErroreModifica(error)
    });
  }

  private caricaMissione(id: number, verifica = false): void {
    this.richiestaDettaglio?.unsubscribe();
    this.erroreCaricamento.set('');
    this.caricamento.set(!verifica);
    if (verifica) {
      // Gli obiettivi restano nascosti fino alla risposta del server.
      this.scadenza.set(null);
      this.secondiRimasti.set(0);
      this.verificaFallita.set(false);
    }
    const istanteRichiesta = performance.now();
    this.richiestaDettaglio = this.missioniService.trova(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: missione }) => {
        if (verifica && !missione.participation) {
          this.svuotaMissione();
          this.sessione.gestisciSessioneScaduta(this.router.url);
          return;
        }
        this.mostraMissione(missione, istanteRichiesta);
        this.caricamento.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.caricamento.set(false);
        if (verifica && error.status !== 404) {
          this.verificaFallita.set(true);
          return;
        }
        this.svuotaMissione();
        if (error.status !== 404) this.erroreCaricamento.set(this.messaggi.leggiMessaggio(error));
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
