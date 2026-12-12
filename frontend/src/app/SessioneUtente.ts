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

  readonly utente = signal<ProfiloUtente | null>(null);
  readonly verificaInCorso = signal(true);

  private caricata = false;
  private versione = 0;
  private verifica: Promise<ProfiloUtente | null> | null = null;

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
      const risultato = await firstValueFrom(this.accountService.leggiProfilo());
      // Un login o logout successivo ha la precedenza.
      if (this.versione === versioneRichiesta) this.impostaUtente(risultato.user);
    } catch (error) {
      if (this.versione === versioneRichiesta) {
        this.impostaUtente(null);
        if (error instanceof HttpErrorResponse && error.status !== 401) {
          this.messaggi.mostraErroreHttp(error);
        }
      }
    } finally {
      this.verifica = null;
    }
    return this.utente();
  }

  impostaUtente(utente: ProfiloUtente | null): void {
    this.versione += 1;
    this.caricata = true;
    this.verificaInCorso.set(false);
    this.utente.set(utente);
  }

  gestisciSessioneScaduta(currentUrl: string): void {
    this.impostaUtente(null);
    this.messaggi.mostraErrore('La sessione è terminata. Accedi di nuovo.');
    const returnUrl = controllaDestinazione(currentUrl, '');
    void this.router.navigate(['/accedi'], returnUrl ? { queryParams: { returnUrl } } : undefined);
  }
}
