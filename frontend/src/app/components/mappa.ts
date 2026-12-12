import * as L from 'leaflet';

export const iconaSegnaposto = L.divIcon({
  className: 'segnaposto',
  iconSize: [44, 44],
  iconAnchor: [22, 42]
});

export function creaMappa(
  contenitore: HTMLElement,
  centro: L.LatLngExpression = [40.849, 14.258],
  zoom = 13
): L.Map {
  const mappa = L.map(contenitore, { scrollWheelZoom: false, zoomAnimation: false }).setView(centro, zoom);
  mappa.attributionControl.setPrefix(false);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(mappa);

  return mappa;
}
