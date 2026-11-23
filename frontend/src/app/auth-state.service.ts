import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AccountService, UserProfile } from './account.service';
import { FeedbackService } from './feedback.service';

export function sanitizeReturnUrl(raw: string | null | undefined, fallback = '/profilo'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return fallback;
  }
  if (raw === '/accedi' || raw.startsWith('/accedi?') || raw === '/registrati' || raw.startsWith('/registrati?')) {
    return fallback;
  }
  return raw;
}

@Injectable({ providedIn: 'root' })
export class AuthStateService {
  private readonly accounts = inject(AccountService);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);

  readonly user = signal<UserProfile | null>(null);
  readonly restoring = signal(true);

  private loaded = false;
  private version = 0;
  private pendingCheck: Promise<UserProfile | null> | null = null;

  ensureSessionLoaded(): Promise<UserProfile | null> {
    if (this.loaded) {
      return Promise.resolve(this.user());
    }
    if (this.pendingCheck) {
      return this.pendingCheck;
    }

    const requestVersion = this.version;
    this.restoring.set(true);
    this.pendingCheck = firstValueFrom(this.accounts.me())
      .then(({ user }) => {
        if (this.version === requestVersion) {
          this.user.set(user);
          this.loaded = true;
          this.restoring.set(false);
        }
        return this.user();
      })
      .catch((error: unknown) => {
        if (this.version === requestVersion) {
          this.user.set(null);
          this.loaded = true;
          this.restoring.set(false);
          if (error instanceof HttpErrorResponse && error.status !== 401) {
            this.feedback.showHttpError(error);
          }
        }
        return this.user();
      })
      .finally(() => {
        this.pendingCheck = null;
      });

    return this.pendingCheck;
  }

  setUser(user: UserProfile | null): void {
    this.version += 1;
    this.loaded = true;
    this.restoring.set(false);
    this.user.set(user);
  }

  handleSessionExpired(currentUrl: string): void {
    this.setUser(null);
    this.feedback.showError('La sessione è terminata. Accedi di nuovo.');
    const returnUrl = sanitizeReturnUrl(currentUrl, '');
    void this.router.navigate(['/accedi'], returnUrl ? { queryParams: { returnUrl } } : undefined);
  }
}
