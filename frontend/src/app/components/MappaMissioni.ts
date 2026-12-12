import { AfterViewInit, Component, ElementRef, OnChanges, OnDestroy, SimpleChanges, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import * as L from 'leaflet';
import type { DettaglioMissione } from '../MissioniService';
import { creaMappa, iconaSegnaposto } from './mappa';

@Component({
  selector: 'app-mappa-missioni',
  imports: [RouterLink],
  template: `
    <section class="card shadow-sm" aria-labelledby="titolo-mappa">
      <h2 class="visually-hidden" id="titolo-mappa">Mappa delle missioni</h2>
      <div class="position-relative">
        <div #contenitoreMappa class="mappa rounded" role="region" aria-label="Mappa interattiva"></div>
        @if (missioneSelezionata(); as missione) {
          <section class="anteprima-missione card shadow p-3" aria-labelledby="titolo-anteprima">
            <div class="d-flex justify-content-between align-items-start gap-2">
              <h3 class="h6 text-break mb-1" id="titolo-anteprima">{{ missione.title }}</h3>
              <button class="btn btn-outline-secondary btn-sm chiudi-anteprima" type="button" aria-label="Chiudi scheda" (click)="missioneSelezionata.set(null)">
                <span class="icona icona-chiudi" aria-hidden="true"></span>
              </button>
            </div>
            <p class="small text-primary-emphasis d-flex align-items-baseline gap-1 text-break mb-0"><span class="icona icona-luogo" aria-hidden="true"></span> {{ missione.locationName || 'Luogo non indicato' }}</p>
            <div class="d-grid d-sm-flex align-items-center justify-content-between gap-2 mt-2">
              <p class="small text-body-secondary mb-0">
                @if (missione.mode === 'SEGRETA_A_TEMPO') {
                  Segreta a tempo
                  @if (missione.durationMinutes !== null) { · {{ missione.durationMinutes }} min }
                } @else {
                  Ordinaria
                }
              </p>
              <a class="btn btn-primary btn-sm" [routerLink]="['/missioni', missione.id]">Apri missione <span class="icona icona-avanti" aria-hidden="true"></span></a>
            </div>
          </section>
        }
      </div>
    </section>
  `,
  styles: `
    .mappa {
      height: clamp(320px, 52vh, 520px);
      background: #e7edf4;
      isolation: isolate;
    }
    .anteprima-missione {
      position: absolute;
      z-index: 1;
      inset-inline: .75rem;
      bottom: 1.5rem;
      max-block-size: calc(100% - 3.5rem);
      overflow: auto;
    }
    .chiudi-anteprima {
      flex: 0 0 2.75rem;
      padding: 0;
      font-size: 1.25rem;
    }
    @media (max-width: 991.98px) {
      .mappa { height: clamp(260px, 43vh, 380px); }
    }
  `
})
export class MappaMissioni implements AfterViewInit, OnChanges, OnDestroy {
  readonly missioni = input.required<readonly DettaglioMissione[]>();
  readonly ricercaAttiva = input.required<boolean>();
  protected readonly missioneSelezionata = signal<DettaglioMissione | null>(null);
  private readonly contenitore = viewChild.required<ElementRef<HTMLDivElement>>('contenitoreMappa');
  private mappa?: L.Map;
  private punti?: L.FeatureGroup;

  ngAfterViewInit(): void {
    this.mappa = creaMappa(this.contenitore().nativeElement);
    this.punti = L.featureGroup().addTo(this.mappa);
    this.aggiornaPunti();
  }

  ngOnChanges(modifiche: SimpleChanges): void {
    if (!modifiche['missioni']) return;
    this.missioneSelezionata.set(null);
    this.aggiornaPunti();
  }

  ngOnDestroy(): void {
    this.mappa?.remove();
  }

  private aggiornaPunti(): void {
    if (!this.mappa || !this.punti) return;
    this.punti.clearLayers();

    for (const missione of this.missioni()) {
      if (missione.latitude === null || missione.longitude === null) continue;

      const marker = L.marker([missione.latitude, missione.longitude], { icon: iconaSegnaposto }).addTo(this.punti);
      marker.on('click', () => this.missioneSelezionata.set(missione));

      const element = marker.getElement();
      element?.setAttribute('aria-label', `Mostra missione: ${missione.title}`);
      element?.addEventListener('keydown', (event) => {
        if (event instanceof KeyboardEvent && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          this.missioneSelezionata.set(missione);
        }
      });
    }

    if (!this.ricercaAttiva()) return;
    const area = this.punti.getBounds();
    if (area.isValid() && !this.mappa.getBounds().contains(area)) {
      this.mappa.fitBounds(area, { padding: [44, 44], maxZoom: 15, animate: false });
    }
  }
}
