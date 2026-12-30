import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

export type TipoMissione = 'ORDINARIA' | 'SEGRETA_A_TEMPO';
export type StatoMissione = 'BOZZA' | 'PUBBLICATA' | 'ARCHIVIATA';
export type DisponibilitaMissione = 'DISPONIBILE' | 'NON_DISPONIBILE';
export type FiltroStato = StatoMissione | 'TUTTE';
export type FiltroDisponibilita = DisponibilitaMissione | 'TUTTE';

export interface DatiObiettivo {
  title: string;
  description: string;
}

export interface ObiettivoMissione extends DatiObiettivo {
  id: number;
  orderIndex: number;
}

export interface StatoPartecipazione {
  status: 'IN_CORSO' | 'COMPLETATA' | 'ABBANDONATA' | 'SCADUTA';
  acceptedAt: string;
  expiresAt: string | null;
  serverNow: string;
}

export interface DettaglioMissione {
  id: number;
  authorId: number;
  author: { id: number; nickname: string };
  title: string;
  summary: string;
  category: string;
  mode: TipoMissione;
  durationMinutes: number | null;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participationConditions: string | null;
  points: number;
  status: StatoMissione;
  availability: DisponibilitaMissione | null;
  objectivesCount: number;
  objectivesHidden: boolean;
  objectives: ObiettivoMissione[];
  participation?: StatoPartecipazione;
  participantsCount?: number;
  canEdit?: boolean;
  createdAt: string;
  updatedAt: string;
}

export function haCoordinate(missione: DettaglioMissione): boolean {
  return missione.latitude !== null && missione.longitude !== null;
}

export function leggiInteroPositivo(testo: string | null): number | null {
  if (!testo || !/^\d+$/.test(testo)) return null;
  const numero = Number(testo);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}

export interface DatiNuovaMissione {
  title: string;
  summary: string;
  category: string;
  mode: TipoMissione;
  durationMinutes: number | null;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participationConditions: string | null;
  points: number;
  objectives: DatiObiettivo[];
}

export type DatiModificaMissione = Partial<DatiNuovaMissione>;

export interface RicercaMissioni {
  q?: string;
  category?: string;
  availability?: FiltroDisponibilita;
  mode?: TipoMissione | 'TUTTE';
  page?: number;
  pageSize?: number;
}

export interface ElencoMissioni {
  quests: DettaglioMissione[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RisultatiMissioni extends ElencoMissioni {
  categories: string[];
}

@Injectable({ providedIn: 'root' })
export class MissioniService {
  private readonly http = inject(HttpClient);
  private readonly opzioniScrittura = {
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  };

  elencaPubbliche(filtri: RicercaMissioni = {}) {
    let params = new HttpParams();
    if (filtri.q?.trim()) params = params.set('q', filtri.q.trim());
    if (filtri.category?.trim()) params = params.set('category', filtri.category.trim());
    if (filtri.availability) params = params.set('availability', filtri.availability);
    if (filtri.mode && filtri.mode !== 'TUTTE') params = params.set('mode', filtri.mode);
    if (filtri.page) params = params.set('page', String(filtri.page));
    if (filtri.pageSize) params = params.set('pageSize', String(filtri.pageSize));
    return this.http.get<RisultatiMissioni>('/api/quests', { params });
  }

  elencaMie(stato: FiltroStato = 'TUTTE', page = 1, pageSize = 20) {
    let params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    if (stato !== 'TUTTE') params = params.set('status', stato);
    return this.http.get<ElencoMissioni>('/api/quests/mine', { params });
  }

  trova(id: number) {
    return this.http.get<{ quest: DettaglioMissione }>(`/api/quests/${id}`, { timeout: 15_000 });
  }

  crea(dati: DatiNuovaMissione) {
    return this.http.post<{ quest: DettaglioMissione }>('/api/quests', dati, this.opzioniScrittura);
  }

  aggiorna(id: number, dati: DatiModificaMissione) {
    return this.http.patch<{ quest: DettaglioMissione }>(`/api/quests/${id}`, dati, this.opzioniScrittura);
  }

  accetta(id: number) {
    return this.http.post<{ quest: DettaglioMissione }>(`/api/quests/${id}/accept`, {}, this.opzioniScrittura);
  }

  pubblica(id: number) {
    return this.http.post<{ quest: DettaglioMissione }>(`/api/quests/${id}/publish`, {}, this.opzioniScrittura);
  }

  archivia(id: number) {
    return this.http.post<{ quest: DettaglioMissione }>(`/api/quests/${id}/archive`, {}, this.opzioniScrittura);
  }
}
