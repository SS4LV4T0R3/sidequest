import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SessioneUtente } from '../SessioneUtente';
import { SceltaPosizione, type PosizioneMissione } from '../components/SceltaPosizione';
import { Messaggi } from '../Messaggi';
import { DatiNuovaMissione, TipoMissione, DatiObiettivo, MissioniService, leggiInteroPositivo } from '../MissioniService';

interface ObiettivoInModifica extends DatiObiettivo {
  idLocale: number;
}

@Component({
  selector: 'app-modulo-missione',
  imports: [RouterLink, SceltaPosizione],
  templateUrl: './ModuloMissione.html'
})
export class ModuloMissione implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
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
    const id = leggiInteroPositivo(idParametro);
    if (id === null) {
      void this.tornaConErrore('Identificativo missione non valido.');
      return;
    }

    this.idModifica.set(id);
    this.caricamento.set(true);
    this.missioniService.trova(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: missione }) => {
        if (missione.authorId !== this.sessione.utente()?.id) {
          void this.tornaConErrore('Solo l’autore può modificare questa missione.', id);
          return;
        }
        if (missione.canEdit === false) {
          void this.tornaConErrore('Questa missione non può più essere modificata.', id);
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
        void this.tornaConErrore(this.messaggi.leggiMessaggio(error));
      }
    });
  }

  private async tornaConErrore(messaggio: string, id?: number): Promise<void> {
    await this.router.navigate(id ? ['/missioni', id] : ['/missioni']);
    this.messaggi.mostraErrore(messaggio);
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

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ quest: missione }) => {
        this.inCorso.set(false);
        void this.router.navigate(['/missioni', missione.id]).then(() => {
          this.messaggi.mostraConferma(id ? 'Missione aggiornata.' : 'Bozza salvata.');
        });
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
      if (!this.idModifica() && obiettivi.length === 1 && !titoloObiettivo && !descrizioneObiettivo) continue;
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
