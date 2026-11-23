import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AccountService } from './account.service';
import { AuthStateService } from './auth-state.service';
import { FeedbackService } from './feedback.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  private readonly accounts = inject(AccountService);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthStateService);
  protected readonly feedback = inject(FeedbackService);
  protected readonly loggingOut = signal(false);

  protected readonly exactPathMatch = {
    paths: 'exact' as const,
    queryParams: 'ignored' as const,
    fragment: 'ignored' as const,
    matrixParams: 'ignored' as const
  };

  ngOnInit(): void {
    void this.auth.ensureSessionLoaded();
  }

  protected clearNotice(): void {
    this.feedback.clear();
  }

  protected logout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.feedback.clear();
    this.accounts.logout().subscribe({
      next: () => {
        this.loggingOut.set(false);
        this.auth.setUser(null);
        this.feedback.showSuccess('Hai effettuato l’uscita.');
        void this.router.navigate(['/accedi']);
      },
      error: (error: HttpErrorResponse) => {
        this.loggingOut.set(false);
        this.feedback.showHttpError(error);
      }
    });
  }
}
