import { AfterViewInit, Component, ElementRef, OnChanges, OnDestroy, computed, input, output, signal, viewChild } from '@angular/core';
import * as L from 'leaflet/dist/leaflet-src.esm.js';
import { creaMappa, iconaSegnaposto } from './mappa';

export interface PosizioneMissione {
  latitudine: number;
  longitudine: number;
}

@Component({
  selector: 'app-scelta-posizione',
  template: `
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
      <div>
        <h2 class="h6 mb-1" id="titolo-scelta-posizione"><span class="icona icona-luogo" aria-hidden="true"></span> Punto sulla mappa <span class="small fw-normal text-body-secondary">(facoltativo)</span></h2>
        <p id="aiuto-scelta-posizione" class="form-text mb-0">Tocca la mappa per scegliere o spostare il punto.</p>
      </div>
      <button class="btn btn-outline-primary btn-sm" type="button" [disabled]="!latitudine() && !longitudine()" (click)="posizioneScelta.emit(null)">
        Rimuovi punto
      </button>
    </div>
    <div #contenitoreMappa class="mappa-posizione border rounded-3" role="region" aria-labelledby="titolo-scelta-posizione"
      aria-describedby="aiuto-scelta-posizione"></div>
    @if (erroreMappa()) {
      <p class="form-text mb-0" aria-live="polite">Mappa non disponibile. Puoi inserire le coordinate a mano.</p>
    }
  `,
  styles: `
    :host { display: block; margin-top: 1rem; }
    .mappa-posizione {
      height: clamp(240px, 42vh, 360px);
      isolation: isolate;
      background: #e7edf4;
      cursor: crosshair;
    }
  `
})
export class SceltaPosizione implements AfterViewInit, OnChanges, OnDestroy {
  readonly latitudine = input.required<string>();
  readonly longitudine = input.required<string>();
  readonly posizioneScelta = output<PosizioneMissione | null>();
  protected readonly erroreMappa = signal(false);

  private readonly contenitore = viewChild.required<ElementRef<HTMLDivElement>>('contenitoreMappa');
  private readonly posizione = computed<L.LatLngTuple | null>(() => {
    const latitude = this.latitudine().trim();
    const longitude = this.longitudine().trim();
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!latitude || !longitude || !Number.isFinite(lat) || !Number.isFinite(lng) ||
        Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lat, lng];
  });
  private mappa?: L.Map;
  private segnaposto?: L.Marker;

  ngAfterViewInit(): void {
    const posizione = this.posizione();
    this.mappa = creaMappa(this.contenitore().nativeElement, errore => this.erroreMappa.set(errore),
      posizione ?? undefined, posizione ? 15 : 13);
    this.mappa.on('click', (event: L.LeafletMouseEvent) => {
      const { lat, lng } = event.latlng.wrap();
      this.posizioneScelta.emit({ latitudine: Number(lat.toFixed(6)), longitudine: Number(lng.toFixed(6)) });
    });
    this.aggiornaSegnaposto();
  }

  ngOnChanges(): void {
    this.aggiornaSegnaposto();
  }

  ngOnDestroy(): void {
    this.mappa?.remove();
  }

  private aggiornaSegnaposto(): void {
    if (!this.mappa) return;
    const posizione = this.posizione();
    if (!posizione) {
      this.segnaposto?.remove();
      this.segnaposto = undefined;
      return;
    }

    if (this.segnaposto) {
      this.segnaposto.setLatLng(posizione);
    } else {
      this.segnaposto = L.marker(posizione, {
        icon: iconaSegnaposto(), interactive: false, keyboard: false
      }).addTo(this.mappa);
    }

    this.mappa.panInside(posizione, { paddingTopLeft: [22, 44], paddingBottomRight: [22, 4], animate: false });
  }
}
