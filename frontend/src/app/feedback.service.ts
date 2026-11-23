import { Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  readonly message = signal('');
  readonly failed = signal(false);

  showSuccess(text: string): void {
    this.failed.set(false);
    this.message.set(text);
  }

  showError(text: string): void {
    this.failed.set(true);
    this.message.set(text);
  }

  showHttpError(error: HttpErrorResponse): void {
    this.showError(this.extractMessage(error));
  }

  clear(): void {
    this.message.set('');
    this.failed.set(false);
  }

  extractMessage(error: HttpErrorResponse): string {
    return error.error?.error?.message ?? 'Il server non è raggiungibile. Riprova tra poco.';
  }
}
