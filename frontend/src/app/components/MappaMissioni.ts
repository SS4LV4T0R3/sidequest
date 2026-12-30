import { AfterViewInit, Component, ElementRef, OnChanges, OnDestroy, SimpleChanges, afterRenderEffect, computed, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import * as L from 'leaflet/dist/leaflet-src.esm.js';
import type { DettaglioMissione } from '../MissioniService';
import { creaMappa, iconaSegnaposto } from './mappa';

@Component({
  selector: 'app-mappa-missioni',
  imports: [RouterLink],
  template: `
    <section class="card overflow-hidden" aria-labelledby="titolo-mappa" (keydown.escape)="chiudiScheda(true)">
      <h2 class="visually-hidden" id="titolo-mappa">Mappa delle missioni</h2>
      @if (erroreMappa()) {
        <p class="small p-2 mb-0" aria-live="polite">Mappa non disponibile. Puoi aprire le missioni dall’elenco.</p>
      }
      <div class="position-relative">
        <div #contenitoreMappa class="mappa" role="region" aria-label="Mappa interattiva"></div>
        @if (missioneSelezionata(); as missione) {
          <section class="anteprima-missione card shadow p-3" aria-labelledby="titolo-anteprima">
            <div class="d-flex justify-content-between align-items-start gap-2">
              <h3 class="h5 fw-semibold text-break mb-1" id="titolo-anteprima">{{ missione.title }}</h3>
              <button class="btn btn-light chiudi-anteprima" type="button" aria-label="Chiudi scheda" (click)="chiudiScheda(true)">
                <span class="icona icona-chiudi" aria-hidden="true"></span>
              </button>
            </div>
            <p class="small text-primary-emphasis d-flex align-items-baseline gap-1 text-break mb-0"><span class="icona icona-luogo" aria-hidden="true"></span> {{ missione.locationName || 'Luogo non indicato' }}</p>
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3">
              <p class="small text-body-secondary mb-0">
                @if (missione.mode === 'SEGRETA_A_TEMPO') {
                  <span class="icona icona-orologio" aria-hidden="true"></span> Segreta a tempo
                  @if (missione.durationMinutes !== null) { · {{ missione.durationMinutes }} min }
                } @else {
                  Ordinaria
                }
              </p>
              <a #apri class="btn btn-primary btn-sm" [routerLink]="['/missioni', missione.id]" queryParamsHandling="preserve">Apri missione <span class="icona icona-avanti" aria-hidden="true"></span></a>
            </div>
            @if (stessoPunto().length) {
              <p class="small fw-semibold border-top pt-2 mt-3 mb-1">Nello stesso punto</p>
              @for (altra of stessoPunto(); track altra.id) {
                <a class="small py-2 text-break" [routerLink]="['/missioni', altra.id]" queryParamsHandling="preserve">{{ altra.title }}</a>
              }
            }
          </section>
        }
      </div>
    </section>
  `,
  styles: `
    .mappa {
      height: clamp(420px, 100dvh - 17rem, 790px);
      isolation: isolate;
    }
    .anteprima-missione {
      position: absolute;
      z-index: 1;
      inset-inline: 1rem;
      max-width: 24rem;
      margin-inline: auto;
      bottom: 1.5rem;
      max-block-size: calc(100% - 3.5rem);
      overflow: auto;
    }
    .chiudi-anteprima {
      flex: 0 0 2.75rem;
      margin: -.5rem -.5rem 0 0;
      padding: 0;
      font-size: 1rem;
    }
    @media (max-width: 991.98px) {
      .mappa { height: clamp(270px, 40svh, 390px); }
      .anteprima-missione { inset-inline: .65rem; }
    }
  `
})
export class MappaMissioni implements AfterViewInit, OnChanges, OnDestroy {
  readonly missioni = input.required<readonly DettaglioMissione[]>();
  readonly ricercaAttiva = input.required<boolean>();
  readonly missioneSelezionata = signal<DettaglioMissione | null>(null);
  protected readonly erroreMappa = signal(false);
  protected readonly stessoPunto = computed(() => {
    const scelta = this.missioneSelezionata();
    if (!scelta) return [];
    return this.missioni().filter(altra => altra.id !== scelta.id &&
      altra.latitude === scelta.latitude && altra.longitude === scelta.longitude);
  });
  private readonly apri = viewChild<ElementRef<HTMLAnchorElement>>('apri');
  private puntoSelezionato?: HTMLElement;
  private readonly contenitore = viewChild.required<ElementRef<HTMLDivElement>>('contenitoreMappa');
  private mappa?: L.Map;
  private punti?: L.FeatureGroup;

  constructor() {
    afterRenderEffect(() => this.apri()?.nativeElement.focus({ preventScroll: true }));
  }

  ngAfterViewInit(): void {
    this.mappa = creaMappa(this.contenitore().nativeElement, errore => this.erroreMappa.set(errore));
    this.punti = L.featureGroup().addTo(this.mappa);
    this.mappa.on('click', () => this.chiudiScheda());
    this.aggiornaPunti();
  }

  ngOnChanges(modifiche: SimpleChanges): void {
    if (!modifiche['missioni']) return;
    this.chiudiScheda();
    this.aggiornaPunti();
  }

  ngOnDestroy(): void {
    this.mappa?.remove();
  }

  protected chiudiScheda(tornaAlPunto = false): void {
    this.puntoSelezionato?.setAttribute('aria-pressed', 'false');
    if (tornaAlPunto) this.puntoSelezionato?.focus({ preventScroll: true });
    this.puntoSelezionato = undefined;
    this.missioneSelezionata.set(null);
  }

  private aggiornaPunti(): void {
    if (!this.mappa || !this.punti) return;
    this.punti.clearLayers();
    const vista = this.mappa.getBounds().pad(-0.1);
    let puntoVisibile = false;

    for (const [indice, missione] of this.missioni().entries()) {
      if (missione.latitude === null || missione.longitude === null) continue;

      const marker = L.marker([missione.latitude, missione.longitude], { icon: iconaSegnaposto(indice + 1) }).addTo(this.punti);
      if (vista.contains(marker.getLatLng())) puntoVisibile = true;
      const element = marker.getElement();
      if (!element) continue;
      element.setAttribute('aria-label', `${indice + 1}. Mostra missione: ${missione.title}`);
      element.setAttribute('aria-pressed', 'false');
      marker.on('click', () => {
        this.chiudiScheda();
        this.puntoSelezionato = element;
        element.setAttribute('aria-pressed', 'true');
        this.missioneSelezionata.set(missione);
      });
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          marker.fire('click');
        }
      });
    }

    const area = this.punti.getBounds();
    if (!area.isValid()) return;
    if (!puntoVisibile || (this.ricercaAttiva() && !vista.contains(area))) {
      this.mappa.fitBounds(area, { padding: [44, 44], maxZoom: 15, animate: false });
    }
  }
}
