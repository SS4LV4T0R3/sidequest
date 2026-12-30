import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export interface ProfiloUtente {
  id: number;
  email: string;
  nickname: string;
  bio: string | null;
  role: 'USER' | 'ADMIN';
  score: number;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly opzioniScrittura = {
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  };

  leggiSessione() {
    return this.http.get<{ user: ProfiloUtente | null }>('/api/auth/session', { timeout: 30_000 });
  }

  registrati(email: string, nickname: string, password: string) {
    return this.http.post<{ user: ProfiloUtente }>('/api/auth/register', { email, nickname, password }, this.opzioniScrittura);
  }

  accedi(email: string, password: string) {
    return this.http.post<{ user: ProfiloUtente }>('/api/auth/login', { email, password }, this.opzioniScrittura);
  }

  esci() {
    return this.http.post<void>('/api/auth/logout', {}, this.opzioniScrittura);
  }

  aggiornaProfilo(nickname: string, bio: string) {
    return this.http.patch<{ user: ProfiloUtente }>('/api/users/me', { nickname, bio }, this.opzioniScrittura);
  }

  elencaUtenti(page: number) {
    return this.http.get<{ users: ProfiloUtente[]; total: number; page: number; pageSize: number }>(
      `/api/admin/users?page=${page}&pageSize=10`
    );
  }

  cambiaStato(id: number, isActive: boolean) {
    return this.http.patch<{ user: ProfiloUtente }>(`/api/admin/users/${id}/status`, { isActive }, this.opzioniScrittura);
  }
}
