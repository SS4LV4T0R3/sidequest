import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AuthStateService } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';
import { QuestItem, QuestService } from '../quest.service';

@Component({
  selector: 'app-my-quests-page',
  imports: [RouterLink],
  template: `
    <section class="panel" aria-labelledby="my-quests-title">
      <div class="section-header">
        <div>
          <h1 id="my-quests-title">Le mie missioni</h1>
          <p class="subtitle">Gestisci le tue bozze, pubblica le missioni pronte o archivia quelle non più disponibili.</p>
        </div>
        <a class="button-link primary-link" routerLink="/missioni/nuova">Nuova missione</a>
      </div>

      <div class="status-tabs" role="group" aria-label="Filtra per stato">
        @for (option of statusOptions; track option.value) {
          <button
            type="button"
            [class.selected]="statusFilter() === option.value"
            [disabled]="busy()"
            (click)="selectStatus(option.value)"
          >
            {{ option.label }}
          </button>
        }
      </div>

      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Titolo</th>
              <th scope="col">Categoria</th>
              <th scope="col">Modalità</th>
              <th scope="col">Obiettivi</th>
              <th scope="col">Stato</th>
              <th scope="col">Azioni</th>
            </tr>
          </thead>
          <tbody>
            @for (quest of quests(); track quest.id) {
              <tr>
                <td><a class="text-link" [routerLink]="['/missioni', quest.id]">{{ quest.title }}</a></td>
                <td>{{ quest.category }}</td>
                <td>
                  @if (quest.mode === 'SECRET_TIMED') {
                    Segreta ({{ quest.durationMinutes }} min)
                  } @else {
                    Ordinaria
                  }
                </td>
                <td>{{ quest.objectivesCount }}</td>
                <td>
                  @if (quest.status === 'DRAFT') {
                    Bozza
                  } @else if (quest.status === 'PUBLISHED') {
                    Pubblicata
                  } @else {
                    Archiviata
                  }
                </td>
                <td>
                  <div class="table-actions">
                    <a class="button-link small-btn" [routerLink]="['/missioni', quest.id]">Dettaglio</a>
                    @if (quest.canEdit) {
                      <a class="button-link small-btn" [routerLink]="['/missioni', quest.id, 'modifica']">Modifica</a>
                    }
                    @if (quest.status === 'DRAFT') {
                      <button type="button" class="small-btn" [disabled]="busy()" (click)="publish(quest)">Pubblica</button>
                    }
                    @if (quest.status === 'PUBLISHED') {
                      <button type="button" class="small-btn" [disabled]="busy()" (click)="archive(quest)">Archivia</button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6">{{ loading() ? 'Caricamento missioni…' : 'Non hai ancora missioni in questa categoria.' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `
})
export class MyQuestsPage implements OnInit {
  private readonly questService = inject(QuestService);
  private readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  protected readonly quests = signal<QuestItem[]>([]);
  protected readonly statusFilter = signal('ALL');
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);

  protected readonly statusOptions = [
    { value: 'ALL', label: 'Tutte' },
    { value: 'DRAFT', label: 'Bozze' },
    { value: 'PUBLISHED', label: 'Pubblicate' },
    { value: 'ARCHIVED', label: 'Archiviate' }
  ];

  ngOnInit(): void {
    this.loadQuests();
  }

  protected selectStatus(status: string): void {
    this.feedback.clear();
    this.statusFilter.set(status);
    this.loadQuests();
  }

  protected publish(quest: QuestItem): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.clear();
    this.questService.publish(quest.id).subscribe({
      next: ({ quest: updated }) => {
        this.busy.set(false);
        this.feedback.showSuccess(`Missione "${updated.title}" pubblicata con successo.`);
        this.loadQuests();
      },
      error: (error: HttpErrorResponse) => this.handleError(error)
    });
  }

  protected archive(quest: QuestItem): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.clear();
    this.questService.archive(quest.id).subscribe({
      next: ({ quest: updated }) => {
        this.busy.set(false);
        this.feedback.showSuccess(`Missione "${updated.title}" archiviata e resa non disponibile.`);
        this.loadQuests();
      },
      error: (error: HttpErrorResponse) => this.handleError(error)
    });
  }

  private loadQuests(): void {
    this.loading.set(true);
    this.questService.listMine(this.statusFilter()).subscribe({
      next: (result) => {
        this.quests.set(result.quests);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.handleError(error);
      }
    });
  }

  private handleError(error: HttpErrorResponse): void {
    this.busy.set(false);
    if (error.status === 401) {
      this.auth.handleSessionExpired(this.router.url);
      return;
    }
    this.feedback.showHttpError(error);
  }
}
