import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AccountService, ProfiloUtente } from './AccountService';
import { Messaggi } from './Messaggi';

export function controllaDestinazione(raw: string | null | undefined, fallback = '/profilo'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return fallback;
  }
  if (raw === '/accedi' || raw.startsWith('/accedi?') || raw === '/registrati' || raw.startsWith('/registrati?')) {
    return fallback;
  }
  return raw;
}

@Injectable({ providedIn: 'root' })
export class SessioneUtente {
  private readonly accountService = inject(AccountService);
  private readonly router = inject(Router);
  private readonly messaggi = inject(Messaggi);
  private readonly canale = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sessione-sidequest');

  readonly utente = signal<ProfiloUtente | null>(null);
  readonly verificaInCorso = signal(true);

  private caricata = false;
  private versione = 0;
  private verifica: Promise<ProfiloUtente | null> | null = null;

  constructor() {
    // Il cookie è condiviso tra le schede.
    this.canale?.addEventListener('message', () => window.location.reload());
  }

  caricaSessione(): Promise<ProfiloUtente | null> {
    if (this.caricata) {
      return Promise.resolve(this.utente());
    }
    if (this.verifica) {
      return this.verifica;
    }

    this.verifica = this.verificaSessione();
    return this.verifica;
  }

  private async verificaSessione(): Promise<ProfiloUtente | null> {
    const versioneRichiesta = this.versione;
    this.verificaInCorso.set(true);

    try {
      const risultato = await firstValueFrom(this.accountService.leggiSessione());
      // Un login o logout successivo ha la precedenza.
      if (this.versione === versioneRichiesta) this.impostaUtente(risultato.user);
    } catch (error) {
      if (this.versione === versioneRichiesta) {
        this.impostaUtente(null);
        if (error instanceof HttpErrorResponse && error.status !== 401) {
          this.caricata = false;
          this.messaggi.mostraErroreHttp(error);
        }
      }
    } finally {
      this.verifica = null;
    }
    return this.utente();
  }

  impostaUtente(utente: ProfiloUtente | null): void {
    const cambiato = this.caricata && this.utente()?.id !== utente?.id;
    this.versione += 1;
    this.caricata = true;
    this.verificaInCorso.set(false);
    this.utente.set(utente);
    if (cambiato) this.canale?.postMessage('sessione cambiata');
  }

  gestisciSessioneScaduta(currentUrl: string): void {
    this.impostaUtente(null);
    const returnUrl = controllaDestinazione(currentUrl, '');
    void this.router.navigate(['/accedi'], returnUrl ? { queryParams: { returnUrl } } : undefined).then(() => {
      this.messaggi.mostraErrore('La sessione è terminata. Accedi di nuovo.');
    });
  }
}
