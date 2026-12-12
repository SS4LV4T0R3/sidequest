import { Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

@Injectable({ providedIn: 'root' })
export class Messaggi {
  readonly testo = signal('');
  readonly errore = signal(false);

  mostraConferma(text: string): void {
    this.errore.set(false);
    this.testo.set(text);
  }

  mostraErrore(text: string): void {
    this.errore.set(true);
    this.testo.set(text);
  }

  mostraErroreHttp(error: HttpErrorResponse): void {
    this.mostraErrore(this.leggiMessaggio(error));
  }

  cancella(): void {
    this.testo.set('');
    this.errore.set(false);
  }

  leggiMessaggio(error: HttpErrorResponse): string {
    return error.error?.error?.message ?? 'Il server non è raggiungibile. Riprova tra poco.';
  }
}
