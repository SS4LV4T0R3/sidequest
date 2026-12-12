import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, switchMap } from 'rxjs';
import { SessioneUtente } from '../SessioneUtente';
import { MappaMissioni } from '../components/MappaMissioni';
import { Messaggi } from '../Messaggi';
import { FiltroDisponibilita, DettaglioMissione, TipoMissione, MissioniService } from '../MissioniService';

@Component({
  selector: 'app-missioni',
  imports: [RouterLink, MappaMissioni],
  styleUrl: './PaginaMissioni.css',
  template: `
    <section aria-labelledby="titolo-missioni">
      <header class="testata-missioni d-flex flex-wrap justify-content-between align-items-center gap-2 rounded-3 mb-2">
        <h1 id="titolo-missioni" class="mb-0">Missioni</h1>
        @if (sessione.utente()) {
          <div class="d-flex flex-wrap gap-2">
            <a class="btn btn-outline-primary btn-sm" routerLink="/missioni/mie">Le mie missioni</a>
            <a class="btn btn-primary btn-sm" routerLink="/missioni/nuova">Nuova missione</a>
          </div>
        }
      </header>

      <form class="filtri-missioni mb-3" aria-label="Cerca missioni" (submit)="applicaFiltri($event)">
        <div class="ricerca-missioni">
          <label class="visually-hidden" for="filtro-parole">Titolo, descrizione o luogo</label>
          <div class="input-group">
            <input class="form-control"
              id="filtro-parole"
              name="q"
              type="search"
              maxlength="100"
              placeholder="Cerca missioni"
              [value]="parole()"
              (input)="parole.set($any($event.target).value)"
            >
            <button class="btn btn-primary" type="submit" [disabled]="caricamento()">Cerca</button>
          </div>
          <button class="btn btn-outline-primary d-lg-none" type="button"
            aria-controls="filtri-missioni" [attr.aria-expanded]="filtriAperti()"
            (click)="filtriAperti.set(!filtriAperti())">
            Filtri
          </button>
        </div>

        <div class="filtri-dettaglio d-lg-grid" id="filtri-missioni" [class.d-none]="!filtriAperti()">
          <div>
            <label class="form-label small mb-1" for="filtro-categoria">Categoria</label>
            <select class="form-select"
              id="filtro-categoria"
              name="category"
              (change)="categoria.set($any($event.target).value)"
            >
              <option value="" [selected]="!categoria()">Tutte</option>
              @for (nome of categorie(); track nome) {
                <option [value]="nome" [selected]="categoria() === nome">{{ nome }}</option>
              }
            </select>
          </div>

          <div>
            <label class="form-label small mb-1" for="filtro-disponibilita">Disponibilità</label>
            <select class="form-select"
              id="filtro-disponibilita"
              name="availability"
              [value]="disponibilita()"
              (change)="disponibilita.set($any($event.target).value)"
            >
              <option value="DISPONIBILE">Disponibili</option>
              <option value="NON_DISPONIBILE">Archiviate</option>
              <option value="TUTTE">Tutte</option>
            </select>
          </div>

          <div>
            <label class="form-label small mb-1" for="filtro-tipo">Modalità</label>
            <select class="form-select"
              id="filtro-tipo"
              name="mode"
              [value]="tipo()"
              (change)="tipo.set($any($event.target).value)"
            >
              <option value="TUTTE">Tutte</option>
              <option value="ORDINARIA">Ordinaria</option>
              <option value="SEGRETA_A_TEMPO">Segreta a tempo</option>
            </select>
          </div>

        </div>
      </form>

      <div class="row g-3 g-lg-4 align-items-start">
        <app-mappa-missioni class="col-lg-7 colonna-mappa" [missioni]="missioni()" [ricercaAttiva]="ricercaAttiva()" />

        <section class="col-lg-5" aria-labelledby="titolo-risultati" [attr.aria-busy]="caricamento()">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <h2 class="h5 mb-0" id="titolo-risultati">Risultati</h2>
            <p class="small text-body-secondary mb-0" role="status">
              @if (caricamento()) {
                Caricamento…
              } @else {
                {{ totale() }} {{ totale() === 1 ? 'missione' : 'missioni' }}
              }
            </p>
          </div>

          <div class="d-grid gap-3">
            @for (missione of missioni(); track missione.id) {
              <article class="card scheda-missione">
                <div class="card-body p-3">
                  <p class="small text-body-secondary mb-1 text-break">
                    {{ missione.category }}
                    @if (missione.mode === 'SEGRETA_A_TEMPO') { · Segreta a tempo · {{ missione.durationMinutes }} min }
                    @if (missione.availability === 'NON_DISPONIBILE') { · Archiviata }
                  </p>
                  <h3 class="h6 mb-2 text-break">{{ missione.title }}</h3>
                  @if (missione.locationName) {
                    <p class="small text-primary-emphasis mb-2 text-break">
                      <span class="icona icona-luogo" aria-hidden="true"></span> {{ missione.locationName }}
                    </p>
                  }
                  <p class="missione-presentazione small text-body-secondary mb-2 text-break">{{ missione.summary }}</p>
                  <a class="collegamento-missione fw-semibold small" [routerLink]="['/missioni', missione.id]"
                    [attr.aria-label]="'Apri missione: ' + missione.title">Apri missione <span class="icona icona-avanti" aria-hidden="true"></span></a>
                </div>
              </article>
            } @empty {
              @if (!caricamento() && !erroreCaricamento()) {
                <p class="card text-body-secondary p-3 mb-0">
                  {{ ricercaAttiva() ? 'Nessuna missione corrisponde ai filtri selezionati.' : 'Non ci sono ancora missioni disponibili.' }}
                </p>
              }
            }
          </div>

          @if (totalePagine() > 1) {
            <nav class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3" aria-label="Pagine missioni">
              <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="caricamento() || pagina() <= 1" (click)="vaiAllaPagina(pagina() - 1)"><span class="icona icona-indietro" aria-hidden="true"></span> Precedente</button>
              <span class="small text-body-secondary">{{ pagina() }} di {{ totalePagine() }}</span>
              <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="caricamento() || pagina() >= totalePagine()" (click)="vaiAllaPagina(pagina() + 1)">Successiva <span class="icona icona-avanti" aria-hidden="true"></span></button>
            </nav>
          }
        </section>
      </div>
    </section>
  `
})
export class PaginaMissioni implements OnInit {
  private readonly missioniService = inject(MissioniService);
  protected readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly missioni = signal<DettaglioMissione[]>([]);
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
  protected readonly disponibilita = signal<FiltroDisponibilita>('DISPONIBILE');
  protected readonly tipo = signal<TipoMissione | 'TUTTE'>('TUTTE');
  protected readonly totalePagine = computed(() => Math.max(1, Math.ceil(this.totale() / this.dimensionePagina)));

  ngOnInit(): void {
    this.route.queryParamMap.pipe(
      // Ignora le risposte dei filtri precedenti.
      switchMap(params => this.cercaMissioni(params)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(risultato => {
      this.missioni.set(risultato.quests);
      this.totale.set(risultato.total);
      this.pagina.set(risultato.page);
      this.categorie.set(risultato.categories);
      this.caricamento.set(false);
    });
  }

  private cercaMissioni(params: ParamMap) {
    const parole = params.get('q') ?? '';
    const categoria = params.get('category') ?? '';
    const disponibilita = this.leggiDisponibilita(params.get('availability'));
    const tipo = this.leggiTipo(params.get('mode'));
    let pagina = Number(params.get('page'));
    if (!Number.isSafeInteger(pagina) || pagina < 1) pagina = 1;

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

  private aggiornaFiltri(pagina: number): void {
    const queryParams: Params = {};
    if (this.parole().trim()) queryParams['q'] = this.parole().trim();
    if (this.categoria().trim()) queryParams['category'] = this.categoria().trim();
    if (this.disponibilita() !== 'DISPONIBILE') queryParams['availability'] = this.disponibilita();
    if (this.tipo() !== 'TUTTE') queryParams['mode'] = this.tipo();
    if (pagina > 1) queryParams['page'] = pagina;
    void this.router.navigate(['/missioni'], { queryParams });
  }
}
