import { Component, ElementRef, OnInit, afterRenderEffect, inject, signal, viewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AccountService } from './AccountService';
import { SessioneUtente } from './SessioneUtente';
import { Messaggi } from './Messaggi';

@Component({
  selector: 'app-radice',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './App.html',
  styleUrl: './App.css'
})
export class App implements OnInit {
  private readonly accountService = inject(AccountService);
  private readonly router = inject(Router);
  protected readonly sessione = inject(SessioneUtente);
  protected readonly messaggi = inject(Messaggi);
  protected readonly uscitaInCorso = signal(false);
  private readonly avviso = viewChild<ElementRef<HTMLElement>>('avviso');

  protected readonly percorsoEsatto = {
    paths: 'exact' as const,
    queryParams: 'ignored' as const,
    fragment: 'ignored' as const,
    matrixParams: 'ignored' as const
  };

  constructor() {
    afterRenderEffect(() => {
      if (this.messaggi.errore()) this.avviso()?.nativeElement.scrollIntoView({ block: 'nearest' });
    });
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationStart) this.messaggi.cancella();
    });
  }

  ngOnInit(): void {
    void this.sessione.caricaSessione();
  }

  protected esci(): void {
    if (this.uscitaInCorso()) return;
    this.uscitaInCorso.set(true);
    this.messaggi.cancella();
    this.accountService.esci().subscribe({
      next: () => {
        this.uscitaInCorso.set(false);
        this.sessione.impostaUtente(null);
        void this.router.navigate(['/accedi']).then(() => {
          this.messaggi.mostraConferma('Hai effettuato l’uscita.');
        });
      },
      error: (error: HttpErrorResponse) => {
        this.uscitaInCorso.set(false);
        this.messaggi.mostraErroreHttp(error);
      }
    });
  }
}
