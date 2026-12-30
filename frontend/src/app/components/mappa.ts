import * as L from 'leaflet/dist/leaflet-src.esm.js';

export function iconaSegnaposto(numero?: number) {
  return L.divIcon({
    className: 'segnaposto',
    html: numero?.toString() ?? '',
    iconSize: [44, 44],
    iconAnchor: [22, 42]
  });
}

export function creaMappa(
  contenitore: HTMLElement,
  segnalaErrore: (errore: boolean) => void,
  centro: L.LatLngExpression = [40.849, 14.258],
  zoom = 13
): L.Map {
  const mappa = L.map(contenitore, { scrollWheelZoom: false, zoomAnimation: false }).setView(centro, zoom);
  mappa.attributionControl.setPrefix(false);

  const sfondo = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
  sfondo.on('load', () => {
    const immagini = sfondo.getContainer()?.querySelectorAll('img') ?? [];
    segnalaErrore(!Array.from(immagini).some(immagine => immagine.naturalWidth > 0));
  });
  sfondo.addTo(mappa);

  return mappa;
}
