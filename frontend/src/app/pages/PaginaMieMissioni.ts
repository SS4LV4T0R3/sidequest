import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { SessioneUtente } from '../SessioneUtente';
import { Messaggi } from '../Messaggi';
import { DettaglioMissione, FiltroStato, MissioniService } from '../MissioniService';

@Component({
  selector: 'app-mie-missioni',
  imports: [RouterLink],
  templateUrl: './PaginaMieMissioni.html'
})
export class PaginaMieMissioni implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly missioniService = inject(MissioniService);
  private readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly router = inject(Router);

  protected readonly missioni = signal<DettaglioMissione[]>([]);
  protected readonly filtroStato = signal<FiltroStato>('TUTTE');
  protected readonly caricamento = signal(false);
  protected readonly inCorso = signal(false);

  protected readonly pagina = signal(1);
  protected readonly totalePagine = signal(1);
  protected readonly erroreCaricamento = signal(false);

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
    this.missioniService.pubblica(missione.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: aggiornata }) => {
        this.inCorso.set(false);
        this.messaggi.mostraConferma(`Missione “${aggiornata.title}” pubblicata.`);
        this.caricaMissioni(this.pagina());
      },
      error: (error: HttpErrorResponse) => this.gestisciErrore(error)
    });
  }

  protected archivia(missione: DettaglioMissione): void {
    if (this.inCorso()) return;
    this.inCorso.set(true);
    this.messaggi.cancella();
    this.missioniService.archivia(missione.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: aggiornata }) => {
        this.inCorso.set(false);
        this.messaggi.mostraConferma(`Missione “${aggiornata.title}” archiviata.`);
        this.caricaMissioni(this.pagina());
      },
      error: (error: HttpErrorResponse) => this.gestisciErrore(error)
    });
  }

  protected caricaMissioni(pagina = 1): void {
    if (this.erroreCaricamento()) this.messaggi.cancella();
    this.erroreCaricamento.set(false);
    this.pagina.set(pagina);
    this.caricamento.set(true);
    this.missioniService.elencaMie(this.filtroStato(), pagina).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (risultato) => {
        const ultimaPagina = Math.max(1, Math.ceil(risultato.total / risultato.pageSize));
        if (pagina > ultimaPagina) {
          this.caricaMissioni(ultimaPagina);
          return;
        }
        this.missioni.set(risultato.quests);
        this.totalePagine.set(ultimaPagina);
        this.caricamento.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.caricamento.set(false);
        this.erroreCaricamento.set(true);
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
