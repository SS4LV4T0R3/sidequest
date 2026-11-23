import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AccountService, UserProfile } from '../account.service';
import { AuthStateService } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';

@Component({
  selector: 'app-admin-users-page',
  template: `
    <section class="panel" aria-labelledby="users-title">
      <h1 id="users-title">Utenti e amministratori</h1>
      <p>{{ total() }} account registrati, inclusi gli amministratori. Disattivando un utente, le sue sessioni vengono chiuse.</p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Nickname</th>
              <th scope="col">Email</th>
              <th scope="col">Ruolo</th>
              <th scope="col">Stato</th>
              <th scope="col">Azione</th>
            </tr>
          </thead>
          <tbody>
            @for (item of users(); track item.id) {
              <tr>
                <td>{{ item.nickname }}</td>
                <td>{{ item.email }}</td>
                <td>{{ item.role === 'ADMIN' ? 'Amministratore' : 'Utente' }}</td>
                <td>{{ item.isActive ? 'Attivo' : 'Disattivato' }}</td>
                <td>
                  @if (item.role === 'USER') {
                    <button type="button" [disabled]="busy()" (click)="changeStatus(item)">
                      {{ item.isActive ? 'Disattiva' : 'Riattiva' }}
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5">{{ busy() ? 'Caricamento account…' : 'Nessun account da mostrare.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <nav class="pagination" aria-label="Pagine utenti">
        <button type="button" [disabled]="busy() || page() <= 1" (click)="loadUsers(page() - 1)">Precedente</button>
        <span>Pagina {{ page() }}</span>
        <button type="button" [disabled]="busy() || page() * 10 >= total()" (click)="loadUsers(page() + 1)">Successiva</button>
      </nav>
    </section>
  `
})
export class AdminUsersPage implements OnInit {
  private readonly accounts = inject(AccountService);
  private readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  protected readonly users = signal<UserProfile[]>([]);
  protected readonly page = signal(1);
  protected readonly total = signal(0);
  protected readonly busy = signal(false);

  ngOnInit(): void {
    this.loadUsers(1);
  }

  protected loadUsers(page: number): void {
    this.busy.set(true);
    this.accounts.users(page).subscribe({
      next: (result) => {
        this.users.set(result.users);
        this.total.set(result.total);
        this.page.set(result.page);
        this.busy.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        if (error.status === 401) {
          this.auth.handleSessionExpired(this.router.url);
          return;
        }
        this.feedback.showHttpError(error);
      }
    });
  }

  protected changeStatus(user: UserProfile): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.clear();
    this.accounts.setActive(user.id, !user.isActive).subscribe({
      next: ({ user: updated }) => {
        this.users.update((list) => list.map((item) => item.id === updated.id ? updated : item));
        this.busy.set(false);
        this.feedback.showSuccess(`Stato di ${updated.nickname} aggiornato.`);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        if (error.status === 401) {
          this.auth.handleSessionExpired(this.router.url);
          return;
        }
        this.feedback.showHttpError(error);
      }
    });
  }
}
