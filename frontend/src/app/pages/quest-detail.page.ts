import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStateService } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';
import { QuestItem, QuestService } from '../quest.service';

@Component({
  selector: 'app-quest-detail-page',
  imports: [RouterLink],
  template: `
    <section class="panel" aria-labelledby="quest-detail-title">
      <div class="breadcrumb">
        <a class="text-link" routerLink="/missioni">← Torna alle missioni</a>
      </div>

      @if (loading()) {
        <p>Caricamento dettaglio missione…</p>
      } @else if (quest(); as item) {
        <div class="section-header">
          <div>
            <div class="card-badges">
              <span class="badge category">{{ item.category }}</span>
              <span class="badge" [class.secret]="item.mode === 'SECRET_TIMED'">
                @if (item.mode === 'SECRET_TIMED') {
                  Segreta a tempo · {{ item.durationMinutes }} min
                } @else {
                  Ordinaria
                }
              </span>
              @if (item.status === 'DRAFT') {
                <span class="badge draft">Bozza privata</span>
              } @else if (item.availability === 'AVAILABLE') {
                <span class="badge">Disponibile</span>
              } @else {
                <span class="badge unavailable">Non disponibile</span>
              }
            </div>
            <h1 id="quest-detail-title">{{ item.title }}</h1>
          </div>

          @if (isAuthor()) {
            <div class="inline-actions">
              @if (item.canEdit) {
                <a class="button-link" [routerLink]="['/missioni', item.id, 'modifica']">Modifica</a>
              }
              @if (item.status === 'DRAFT') {
                <button class="primary compact" type="button" [disabled]="busy()" (click)="publish(item)">
                  {{ busy() ? 'Attendi…' : 'Pubblica missione' }}
                </button>
              }
              @if (item.status === 'PUBLISHED') {
                <button type="button" [disabled]="busy()" (click)="archive(item)">
                  {{ busy() ? 'Attendi…' : 'Archivia missione' }}
                </button>
              }
            </div>
          }
        </div>

        <p class="detail-summary">{{ item.summary }}</p>

        <dl class="details">
          <div><dt>Autore</dt><dd>{{ item.author.nickname }}</dd></div>
          <div><dt>Punteggio previsto</dt><dd>{{ item.points }} punti</dd></div>
          @if (item.mode === 'SECRET_TIMED' && item.durationMinutes !== null) {
            <div><dt>Tempo massimo</dt><dd>{{ item.durationMinutes }} minuti dall’accettazione</dd></div>
          }
          @if (item.locationName) {
            <div><dt>Luogo</dt><dd>{{ item.locationName }}</dd></div>
          }
          @if (item.latitude !== null && item.longitude !== null) {
            <div><dt>Coordinate</dt><dd>{{ item.latitude }}, {{ item.longitude }}</dd></div>
          }
          @if (item.participationConditions) {
            <div><dt>Condizioni di partecipazione</dt><dd>{{ item.participationConditions }}</dd></div>
          }
        </dl>

        @if (isAuthor() && item.canEdit === false) {
          <p class="info-box">
            @if (item.status === 'ARCHIVED') {
              Questa missione è archiviata e non può più essere modificata.
            } @else {
              Questa missione ha già partecipanti attivi o registrati e non può più essere modificata.
            }
          </p>
        }

        <section class="objectives-section" aria-labelledby="objectives-heading">
          <h2 id="objectives-heading">Obiettivi ({{ item.objectivesCount }})</h2>
          @if (item.objectivesHidden) {
            <p class="info-box">
              Questa è una missione segreta a tempo con {{ item.objectivesCount }}
              {{ item.objectivesCount === 1 ? 'obiettivo' : 'obiettivi' }}.
              Gli obiettivi saranno visibili solo dopo l’accettazione e avrai {{ item.durationMinutes }} minuti per completarli.
            </p>
          } @else if (item.objectives.length > 0) {
            <ol class="objectives-list">
              @for (objective of item.objectives; track objective.id) {
                <li>
                  <strong>{{ objective.title }}</strong>
                  <p>{{ objective.description }}</p>
                </li>
              }
            </ol>
          } @else {
            <p class="empty-state">Nessun obiettivo aggiunto finora. Aggiungine almeno uno prima di pubblicare la missione.</p>
          }
        </section>
      } @else {
        <p class="empty-state">Missione non trovata o non accessibile.</p>
      }
    </section>
  `
})
export class QuestDetailPage implements OnInit {
  private readonly questService = inject(QuestService);
  private readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly quest = signal<QuestItem | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly isAuthor = computed(() => {
    const user = this.auth.user();
    const item = this.quest();
    return user !== null && item !== null && user.id === item.authorId;
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const id = Number(params.get('id'));
        if (!Number.isSafeInteger(id) || id < 1) {
          this.quest.set(null);
          this.loading.set(false);
          return;
        }
        this.loadQuest(id);
      });
  }

  protected publish(item: QuestItem): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.clear();
    this.questService.publish(item.id).subscribe({
      next: ({ quest }) => {
        this.quest.set(quest);
        this.busy.set(false);
        this.feedback.showSuccess('Missione pubblicata con successo.');
      },
      error: (error: HttpErrorResponse) => this.handleMutationError(error)
    });
  }

  protected archive(item: QuestItem): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.clear();
    this.questService.archive(item.id).subscribe({
      next: ({ quest }) => {
        this.quest.set(quest);
        this.busy.set(false);
        this.feedback.showSuccess('Missione archiviata e resa non disponibile.');
      },
      error: (error: HttpErrorResponse) => this.handleMutationError(error)
    });
  }

  private loadQuest(id: number): void {
    this.loading.set(true);
    this.questService.getById(id).subscribe({
      next: ({ quest }) => {
        this.quest.set(quest);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.quest.set(null);
        this.loading.set(false);
        if (error.status !== 404) {
          this.feedback.showHttpError(error);
        }
      }
    });
  }

  private handleMutationError(error: HttpErrorResponse): void {
    this.busy.set(false);
    if (error.status === 401) {
      this.auth.handleSessionExpired(this.router.url);
      return;
    }
    this.feedback.showHttpError(error);
  }
}
