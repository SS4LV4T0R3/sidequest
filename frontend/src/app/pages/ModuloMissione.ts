import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SessioneUtente } from '../SessioneUtente';
import { SceltaPosizione, type PosizioneMissione } from '../components/SceltaPosizione';
import { Messaggi } from '../Messaggi';
import { DatiNuovaMissione, TipoMissione, DatiObiettivo, MissioniService } from '../MissioniService';

interface ObiettivoInModifica extends DatiObiettivo {
  idLocale: number;
}

@Component({
  selector: 'app-modulo-missione',
  imports: [RouterLink, SceltaPosizione],
  template: `
    <section class="card shadow-sm rounded-4 scheda-modulo mx-auto p-3 p-sm-4" aria-labelledby="titolo-modulo-missione">
      <div class="small mb-3">
        <a class="d-inline-flex align-items-center gap-1" [routerLink]="idModifica() ? ['/missioni', idModifica()] : '/missioni'">
          <span class="icona icona-indietro" aria-hidden="true"></span> {{ idModifica() ? 'Torna al dettaglio' : 'Torna alle missioni' }}
        </a>
      </div>

      <h1 class="d-flex align-items-center gap-2 mb-3" id="titolo-modulo-missione"><span class="riquadro-icona"><span class="icona icona-modifica" aria-hidden="true"></span></span> {{ idModifica() ? 'Modifica missione' : 'Nuova missione' }}</h1>
      <p class="text-body-secondary">
        @if (idModifica()) {
          Aggiorna i dettagli e gli obiettivi della missione finché non ha partecipanti.
        } @else {
          La missione viene salvata come bozza privata. Potrai pubblicarla dopo aver aggiunto almeno un obiettivo.
        }
      </p>

      @if (caricamento()) {
        <p>Caricamento dati della missione…</p>
      } @else {
        <form (submit)="salva($event)">
          <label class="form-label" for="missione-titolo">Titolo</label>
          <input class="form-control"
            id="missione-titolo"
            name="title"
            type="text"
            maxlength="120"
            required
            [value]="titolo()"
            (input)="titolo.set($any($event.target).value)"
          >

          <label class="form-label mt-3" for="missione-presentazione">Presentazione</label>
          <textarea class="form-control"
            id="missione-presentazione"
            name="summary"
            rows="4"
            maxlength="2000"
            required
            [value]="presentazione()"
            (input)="presentazione.set($any($event.target).value)"
          ></textarea>
          <div class="form-text">Visibile nell’elenco pubblico anche per le missioni segrete a tempo.</div>

          <div class="row g-3 mt-0">
            <div class="col-sm-6">
              <label class="form-label" for="missione-categoria">Categoria</label>
              <input class="form-control"
                id="missione-categoria"
                name="category"
                type="text"
                list="suggerimenti-categoria"
                maxlength="50"
                required
                [value]="categoria()"
                (input)="categoria.set($any($event.target).value)"
              >
              <datalist id="suggerimenti-categoria">
                <option value="Esplorazione"></option>
                <option value="Fotografia"></option>
                <option value="Cultura"></option>
                <option value="Enigma"></option>
                <option value="Creatività"></option>
                <option value="Natura"></option>
              </datalist>
            </div>

            <div class="col-sm-6">
              <label class="form-label" for="missione-punti">Punteggio</label>
              <input class="form-control"
                id="missione-punti"
                name="points"
                type="number"
                min="10"
                max="1000"
                step="1"
                required
                [value]="punti()"
                (input)="punti.set($any($event.target).value)"
              >
            </div>
          </div>

          <div class="row g-3 mt-0">
            <div class="col-sm-6">
              <label class="form-label" for="missione-tipo">Modalità</label>
              <select class="form-select"
                id="missione-tipo"
                name="mode"
                [value]="tipo()"
                (change)="cambiaTipo($any($event.target).value)"
              >
                <option value="ORDINARIA">Ordinaria</option>
                <option value="SEGRETA_A_TEMPO">Segreta a tempo</option>
              </select>
            </div>

            @if (tipo() === 'SEGRETA_A_TEMPO') {
              <div class="col-sm-6">
                <label class="form-label" for="missione-durata">Durata (minuti)</label>
                <input class="form-control"
                  id="missione-durata"
                  name="durationMinutes"
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  required
                  [value]="durataMinuti()"
                  (input)="durataMinuti.set($any($event.target).value)"
                >
                <div class="form-text">Intero tra 1 e 1440 minuti.</div>
              </div>
            }
          </div>

          <label class="form-label mt-3" for="missione-luogo">Luogo <span class="small text-body-secondary fw-normal">(facoltativo)</span></label>
          <input class="form-control"
            id="missione-luogo"
            name="locationName"
            type="text"
            maxlength="120"
            placeholder="Es. Centro storico di Napoli"
            [value]="luogo()"
            (input)="luogo.set($any($event.target).value)"
          >

          <app-scelta-posizione
            [latitudine]="latitudine()"
            [longitudine]="longitudine()"
            (posizioneScelta)="impostaPosizione($event)"
          />

          <div class="row g-3 mt-0">
            <div class="col-sm-6">
              <label class="form-label" for="missione-latitudine">Latitudine <span class="small text-body-secondary fw-normal">(facoltativa)</span></label>
              <input class="form-control"
                id="missione-latitudine"
                name="latitude"
                type="number"
                min="-90"
                max="90"
                step="any"
                placeholder="Es. 40.8518"
                [value]="latitudine()"
                (input)="latitudine.set($any($event.target).value)"
              >
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="missione-longitudine">Longitudine <span class="small text-body-secondary fw-normal">(facoltativa)</span></label>
              <input class="form-control"
                id="missione-longitudine"
                name="longitude"
                type="number"
                min="-180"
                max="180"
                step="any"
                placeholder="Es. 14.2681"
                [value]="longitudine()"
                (input)="longitudine.set($any($event.target).value)"
              >
            </div>
          </div>
          <div class="form-text">Puoi anche inserire le coordinate a mano. Compila entrambi i campi o lasciali vuoti.</div>

          <label class="form-label mt-3" for="missione-condizioni">Condizioni di partecipazione <span class="small text-body-secondary fw-normal">(facoltative)</span></label>
          <textarea class="form-control"
            id="missione-condizioni"
            name="participationConditions"
            rows="2"
            maxlength="500"
            placeholder="Es. Smartphone con fotocamera o accesso in orario diurno"
            [value]="condizioni()"
            (input)="condizioni.set($any($event.target).value)"
          ></textarea>

          <fieldset class="border border-primary-subtle rounded-3 bg-primary-subtle p-3 mt-4">
            <legend class="h5 float-none w-auto px-2">Obiettivi della missione</legend>
            <p class="text-body-secondary">Gli obiettivi vengono salvati insieme alla missione. Per pubblicarla serve almeno un obiettivo.</p>

            @for (obiettivo of obiettivi(); track obiettivo.idLocale; let index = $index) {
              <div class="card p-3 mb-3">
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <strong>Obiettivo {{ index + 1 }}</strong>
                  <button type="button" class="btn btn-outline-danger btn-sm" [disabled]="inCorso()" (click)="rimuoviObiettivo(obiettivo.idLocale)">
                    Rimuovi
                  </button>
                </div>
                <label class="form-label mt-3" [for]="'titolo-obiettivo-' + obiettivo.idLocale">Titolo obiettivo</label>
                <input class="form-control"
                  [id]="'titolo-obiettivo-' + obiettivo.idLocale"
                  type="text"
                  maxlength="120"
                  required
                  [value]="obiettivo.title"
                  (input)="modificaObiettivo(obiettivo.idLocale, 'title', $any($event.target).value)"
                >
                <label class="form-label mt-3" [for]="'descrizione-obiettivo-' + obiettivo.idLocale">Descrizione obiettivo</label>
                <textarea class="form-control"
                  [id]="'descrizione-obiettivo-' + obiettivo.idLocale"
                  rows="2"
                  maxlength="1000"
                  required
                  [value]="obiettivo.description"
                  (input)="modificaObiettivo(obiettivo.idLocale, 'description', $any($event.target).value)"
                ></textarea>
              </div>
            } @empty {
              <p class="text-body-secondary">Nessun obiettivo inserito.</p>
            }

            <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="inCorso() || obiettivi().length >= 20" (click)="aggiungiObiettivo()">
              <span class="icona icona-aggiungi" aria-hidden="true"></span> Aggiungi obiettivo
            </button>
          </fieldset>

          <div class="d-grid d-sm-flex mt-4">
            <button class="btn btn-primary" type="submit" [disabled]="inCorso()">
              <span class="icona icona-conferma" aria-hidden="true"></span>
              @if (inCorso()) {
                Attendi…
              } @else if (idModifica()) {
                Salva modifiche
              } @else {
                Crea bozza missione
              }
            </button>
          </div>
        </form>
      }
    </section>
  `
})
export class ModuloMissione implements OnInit {
  private readonly missioniService = inject(MissioniService);
  private readonly sessione = inject(SessioneUtente);
  private readonly messaggi = inject(Messaggi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly idModifica = signal<number | null>(null);
  protected readonly caricamento = signal(false);
  protected readonly inCorso = signal(false);

  protected readonly titolo = signal('');
  protected readonly presentazione = signal('');
  protected readonly categoria = signal('');
  protected readonly tipo = signal<TipoMissione>('ORDINARIA');
  protected readonly durataMinuti = signal('30');
  protected readonly punti = signal('100');
  protected readonly luogo = signal('');
  protected readonly latitudine = signal('');
  protected readonly longitudine = signal('');
  protected readonly condizioni = signal('');
  protected readonly obiettivi = signal<ObiettivoInModifica[]>([]);

  private prossimoIdObiettivo = 1;

  ngOnInit(): void {
    const idParametro = this.route.snapshot.paramMap.get('id');
    if (!idParametro) {
      this.aggiungiObiettivo();
      return;
    }
    const id = Number(idParametro);
    if (!Number.isSafeInteger(id) || id < 1) {
      this.messaggi.mostraErrore('Identificativo missione non valido.');
      void this.router.navigate(['/missioni']);
      return;
    }

    this.idModifica.set(id);
    this.caricamento.set(true);
    this.missioniService.trova(id).subscribe({
      next: ({ quest: missione }) => {
        if (missione.authorId !== this.sessione.utente()?.id) {
          this.messaggi.mostraErrore('Solo l’autore può modificare questa missione.');
          void this.router.navigate(['/missioni', id]);
          return;
        }
        if (missione.canEdit === false) {
          this.messaggi.mostraErrore('Questa missione non può più essere modificata.');
          void this.router.navigate(['/missioni', id]);
          return;
        }
        this.titolo.set(missione.title);
        this.presentazione.set(missione.summary);
        this.categoria.set(missione.category);
        this.tipo.set(missione.mode);
        this.durataMinuti.set(String(missione.durationMinutes ?? 30));
        this.punti.set(String(missione.points));
        this.luogo.set(missione.locationName ?? '');
        this.latitudine.set(String(missione.latitude ?? ''));
        this.longitudine.set(String(missione.longitude ?? ''));
        this.condizioni.set(missione.participationConditions ?? '');
        this.obiettivi.set(
          missione.objectives.map((obiettivo) => ({
            idLocale: this.prossimoIdObiettivo++,
            title: obiettivo.title,
            description: obiettivo.description
          }))
        );
        this.caricamento.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.caricamento.set(false);
        if (error.status === 401) {
          this.sessione.gestisciSessioneScaduta(this.router.url);
          return;
        }
        this.messaggi.mostraErroreHttp(error);
        void this.router.navigate(['/missioni']);
      }
    });
  }

  protected cambiaTipo(valore: string): void {
    this.tipo.set(valore === 'SEGRETA_A_TEMPO' ? 'SEGRETA_A_TEMPO' : 'ORDINARIA');
  }

  protected impostaPosizione(posizione: PosizioneMissione | null): void {
    this.latitudine.set(posizione ? String(posizione.latitudine) : '');
    this.longitudine.set(posizione ? String(posizione.longitudine) : '');
  }

  protected aggiungiObiettivo(): void {
    if (this.obiettivi().length >= 20) return;
    this.obiettivi.update((elenco) => [...elenco, { idLocale: this.prossimoIdObiettivo++, title: '', description: '' }]);
  }

  protected rimuoviObiettivo(idLocale: number): void {
    this.obiettivi.update((elenco) => elenco.filter((obiettivo) => obiettivo.idLocale !== idLocale));
  }

  protected modificaObiettivo(idLocale: number, campo: 'title' | 'description', valore: string): void {
    this.obiettivi.update(elenco => elenco.map(obiettivo => {
      if (obiettivo.idLocale !== idLocale) return obiettivo;
      return { ...obiettivo, [campo]: valore };
    }));
  }

  protected salva(event: Event): void {
    event.preventDefault();
    if (this.inCorso()) return;

    const dati = this.preparaDati();
    if (!dati) return;

    this.inCorso.set(true);
    this.messaggi.cancella();
    const id = this.idModifica();
    const request$ = id ? this.missioniService.aggiorna(id, dati) : this.missioniService.crea(dati);

    request$.subscribe({
      next: ({ quest: missione }) => {
        this.inCorso.set(false);
        this.messaggi.mostraConferma(
          id ? 'Missione aggiornata con successo.' : 'Bozza della missione creata con successo.'
        );
        void this.router.navigate(['/missioni', missione.id]);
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

  private preparaDati(): DatiNuovaMissione | null {
    const titolo = this.titolo().trim();
    const presentazione = this.presentazione().trim();
    const categoria = this.categoria().trim();
    if (!titolo || !presentazione || !categoria) {
      this.messaggi.mostraErrore('Titolo, presentazione e categoria sono obbligatori.');
      return null;
    }

    const tipo = this.tipo();
    let durataMinuti: number | null = null;
    if (tipo === 'SEGRETA_A_TEMPO') {
      const testoDurata = this.durataMinuti().trim();
      const durata = Number(testoDurata);
      if (!testoDurata || !Number.isSafeInteger(durata) || durata < 1 || durata > 1440) {
        this.messaggi.mostraErrore('Indica una durata intera tra 1 e 1440 minuti per le missioni segrete.');
        return null;
      }
      durataMinuti = durata;
    }

    const punti = Number(this.punti().trim());
    if (!Number.isSafeInteger(punti) || punti < 10 || punti > 1000) {
      this.messaggi.mostraErrore('Il punteggio deve essere un intero tra 10 e 1000.');
      return null;
    }

    const testoLatitudine = this.latitudine().trim();
    const testoLongitudine = this.longitudine().trim();
    const latitudine = testoLatitudine === '' ? null : Number(testoLatitudine);
    const longitudine = testoLongitudine === '' ? null : Number(testoLongitudine);
    if ((latitudine === null && longitudine !== null) || (latitudine !== null && longitudine === null)) {
      this.messaggi.mostraErrore('Indica sia la latitudine sia la longitudine oppure lasciale entrambe vuote.');
      return null;
    }
    if (latitudine !== null && (!Number.isFinite(latitudine) || latitudine < -90 || latitudine > 90)) {
      this.messaggi.mostraErrore('La latitudine deve essere compresa tra -90 e 90.');
      return null;
    }
    if (longitudine !== null && (!Number.isFinite(longitudine) || longitudine < -180 || longitudine > 180)) {
      this.messaggi.mostraErrore('La longitudine deve essere compresa tra -180 e 180.');
      return null;
    }

    const obiettiviValidi: DatiObiettivo[] = [];
    const obiettivi = this.obiettivi();
    for (let i = 0; i < obiettivi.length; i++) {
      const obiettivo = obiettivi[i];
      const titoloObiettivo = obiettivo.title.trim();
      const descrizioneObiettivo = obiettivo.description.trim();
      if (!titoloObiettivo || !descrizioneObiettivo) {
        this.messaggi.mostraErrore(`Completa titolo e descrizione dell’obiettivo ${i + 1}.`);
        return null;
      }
      obiettiviValidi.push({ title: titoloObiettivo, description: descrizioneObiettivo });
    }

    return {
      title: titolo,
      summary: presentazione,
      category: categoria,
      mode: tipo,
      durationMinutes: durataMinuti,
      latitude: latitudine,
      longitude: longitudine,
      locationName: this.luogo().trim() || null,
      participationConditions: this.condizioni().trim() || null,
      points: punti,
      objectives: obiettiviValidi
    };
  }
}
