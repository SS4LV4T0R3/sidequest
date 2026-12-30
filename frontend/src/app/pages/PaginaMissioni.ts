import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, merge, switchMap } from 'rxjs';
import { SessioneUtente } from '../SessioneUtente';
import { MappaMissioni } from '../components/MappaMissioni';
import { Messaggi } from '../Messaggi';
import { FiltroDisponibilita, DettaglioMissione, TipoMissione, MissioniService, haCoordinate, leggiInteroPositivo } from '../MissioniService';

@Component({
  selector: 'app-missioni',
  imports: [RouterLink, MappaMissioni],
  styleUrl: './PaginaMissioni.css',
  templateUrl: './PaginaMissioni.html'
})
export class PaginaMissioni implements OnInit {
  private readonly missioniService = inject(MissioniService);
  protected readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly richiestaRipetuta = new Subject<ParamMap>();

  protected readonly missioni = signal<DettaglioMissione[]>([]);
  protected readonly haCoordinate = haCoordinate;
  protected readonly categorie = signal<string[]>([]);
  protected readonly totale = signal(0);
  protected readonly pagina = signal(1);
  protected readonly dimensionePagina = 10;
  protected readonly caricamento = signal(false);
  protected readonly erroreCaricamento = signal(false);
  protected readonly ricercaAttiva = signal(false);
  protected readonly filtriAperti = signal(false);

  protected readonly parole = signal('');
  protected readonly categoria = signal('');
  protected readonly categoriaAssente = computed(() => this.categoria() !== '' && !this.categorie().includes(this.categoria()));
  protected readonly disponibilita = signal<FiltroDisponibilita>('DISPONIBILE');
  protected readonly tipo = signal<TipoMissione | 'TUTTE'>('TUTTE');
  protected readonly totalePagine = computed(() => Math.max(1, Math.ceil(this.totale() / this.dimensionePagina)));

  ngOnInit(): void {
    merge(this.route.queryParamMap, this.richiestaRipetuta).pipe(
      // Ignora le risposte dei filtri precedenti.
      switchMap(params => this.cercaMissioni(params)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(risultato => {
      const ultima = Math.max(1, Math.ceil(risultato.total / risultato.pageSize));
      if (risultato.page > ultima) {
        this.aggiornaFiltri(ultima, true);
        return;
      }
      this.missioni.set(risultato.quests);
      this.totale.set(risultato.total);
      this.pagina.set(risultato.page);
      this.categorie.set(risultato.categories);
      const filtro = this.categoria().trim().toLowerCase().normalize();
      const nome = risultato.categories.find(categoria => categoria.toLowerCase().normalize() === filtro);
      if (nome) this.categoria.set(nome);
      this.caricamento.set(false);
    });
  }

  protected riprova(): void {
    this.messaggi.cancella();
    this.richiestaRipetuta.next(this.route.snapshot.queryParamMap);
  }

  private cercaMissioni(params: ParamMap) {
    const parole = params.get('q') ?? '';
    const categoria = params.get('category') ?? '';
    const disponibilita = this.leggiDisponibilita(params.get('availability'));
    const tipo = this.leggiTipo(params.get('mode'));
    const pagina = leggiInteroPositivo(params.get('page')) ?? 1;

    this.parole.set(parole);
    this.categoria.set(categoria);
    this.disponibilita.set(disponibilita);
    this.tipo.set(tipo);
    this.pagina.set(pagina);
    this.ricercaAttiva.set(parole !== '' || categoria !== '' || disponibilita !== 'DISPONIBILE' || tipo !== 'TUTTE');
    this.caricamento.set(true);
    this.erroreCaricamento.set(false);

    const filtri = {
      q: parole,
      category: categoria,
      availability: disponibilita,
      mode: tipo,
      page: pagina,
      pageSize: this.dimensionePagina
    };
    return this.missioniService.elencaPubbliche(filtri).pipe(
      catchError((error: HttpErrorResponse) => {
        this.missioni.set([]);
        this.totale.set(0);
        this.caricamento.set(false);
        this.erroreCaricamento.set(true);
        this.messaggi.mostraErroreHttp(error);
        return EMPTY;
      })
    );
  }

  // I link salvati prima della traduzione restano validi.
  private leggiDisponibilita(valore: string | null): FiltroDisponibilita {
    const filtro = valore?.toUpperCase();
    if (filtro === 'NON_DISPONIBILE' || filtro === 'UNAVAILABLE') return 'NON_DISPONIBILE';
    if (filtro === 'TUTTE' || filtro === 'ALL') return 'TUTTE';
    return 'DISPONIBILE';
  }

  private leggiTipo(valore: string | null): TipoMissione | 'TUTTE' {
    const tipo = valore?.toUpperCase();
    if (tipo === 'ORDINARIA' || tipo === 'ORDINARY') return 'ORDINARIA';
    if (tipo === 'SEGRETA_A_TEMPO' || tipo === 'SECRET_TIMED') return 'SEGRETA_A_TEMPO';
    return 'TUTTE';
  }

  protected applicaFiltri(event: Event): void {
    event.preventDefault();
    this.filtriAperti.set(false);
    this.messaggi.cancella();
    this.aggiornaFiltri(1);
  }

  protected vaiAllaPagina(pagina: number): void {
    this.aggiornaFiltri(pagina);
  }

  private aggiornaFiltri(pagina: number, sostituisci = false): void {
    const queryParams: Params = {};
    if (this.parole().trim()) queryParams['q'] = this.parole().trim();
    if (this.categoria().trim()) queryParams['category'] = this.categoria().trim();
    if (this.disponibilita() !== 'DISPONIBILE') queryParams['availability'] = this.disponibilita();
    if (this.tipo() !== 'TUTTE') queryParams['mode'] = this.tipo();
    if (pagina > 1) queryParams['page'] = pagina;
    const destinazione = this.router.createUrlTree(['/missioni'], { queryParams });
    if (this.router.serializeUrl(destinazione) === this.router.url) {
      this.riprova();
      return;
    }
    void this.router.navigateByUrl(destinazione, { replaceUrl: sostituisci });
  }
}
