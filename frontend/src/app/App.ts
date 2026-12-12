import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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

  protected readonly percorsoEsatto = {
    paths: 'exact' as const,
    queryParams: 'ignored' as const,
    fragment: 'ignored' as const,
    matrixParams: 'ignored' as const
  };

  ngOnInit(): void {
    void this.sessione.caricaSessione();
  }

  protected cancellaMessaggio(): void {
    this.messaggi.cancella();
  }

  protected esci(): void {
    if (this.uscitaInCorso()) return;
    this.uscitaInCorso.set(true);
    this.messaggi.cancella();
    this.accountService.esci().subscribe({
      next: () => {
        this.uscitaInCorso.set(false);
        this.sessione.impostaUtente(null);
        this.messaggi.mostraConferma('Hai effettuato l’uscita.');
        void this.router.navigate(['/accedi']);
      },
      error: (error: HttpErrorResponse) => {
        this.uscitaInCorso.set(false);
        this.messaggi.mostraErroreHttp(error);
      }
    });
  }
}
