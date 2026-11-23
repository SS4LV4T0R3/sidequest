import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { AuthStateService } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';
import { AvailabilityFilter, QuestItem, QuestMode, QuestService } from '../quest.service';

@Component({
  selector: 'app-quests-list-page',
  imports: [RouterLink],
  template: `
    <section class="panel" aria-labelledby="quests-title">
      <div class="section-header">
        <div>
          <h1 id="quests-title">Esplora le missioni</h1>
          <p class="subtitle">Consulta le missioni pubblicate, filtra per categoria o disponibilità e scopri le sfide disponibili.</p>
        </div>
        @if (auth.user()) {
          <div class="inline-actions">
            <a class="button-link" routerLink="/missioni/mie">Le mie missioni</a>
            <a class="button-link primary-link" routerLink="/missioni/nuova">Nuova missione</a>
          </div>
        }
      </div>

      <form class="filter-bar" (submit)="applyFilters($event)">
        <div class="field">
          <label for="filter-q">Parole chiave</label>
          <input
            id="filter-q"
            name="q"
            type="search"
            maxlength="100"
            placeholder="Titolo, descrizione o luogo"
            [value]="keyword()"
            (input)="keyword.set($any($event.target).value)"
          >
        </div>

        <div class="field">
          <label for="filter-category">Categoria</label>
          <select
            id="filter-category"
            name="category"
            [value]="category()"
            (change)="category.set($any($event.target).value)"
          >
            <option value="">Tutte le categorie</option>
            @for (item of categories(); track item) {
              <option [value]="item">{{ item }}</option>
            }
          </select>
        </div>

        <div class="field">
          <label for="filter-availability">Disponibilità</label>
          <select
            id="filter-availability"
            name="availability"
            [value]="availability()"
            (change)="availability.set($any($event.target).value)"
          >
            <option value="AVAILABLE">Disponibili</option>
            <option value="UNAVAILABLE">Non disponibili (archiviate)</option>
            <option value="ALL">Tutte (pubblicate e archiviate)</option>
          </select>
        </div>

        <div class="field">
          <label for="filter-mode">Modalità</label>
          <select
            id="filter-mode"
            name="mode"
            [value]="mode()"
            (change)="mode.set($any($event.target).value)"
          >
            <option value="ALL">Tutte le modalità</option>
            <option value="ORDINARY">Ordinaria</option>
            <option value="SECRET_TIMED">Segreta a tempo</option>
          </select>
        </div>

        <div class="filter-actions">
          <button class="primary compact" type="submit" [disabled]="loading()">Cerca</button>
          <button type="button" [disabled]="loading()" (click)="resetFilters()">Azzera</button>
        </div>
      </form>

      <p class="results-meta">
        @if (loading()) {
          Caricamento missioni in corso…
        } @else {
          {{ total() }} {{ total() === 1 ? 'missione trovata' : 'missioni trovate' }}
        }
      </p>

      <div class="quest-grid">
        @for (quest of quests(); track quest.id) {
          <article class="quest-card">
            <div class="card-badges">
              <span class="badge category">{{ quest.category }}</span>
              <span class="badge" [class.secret]="quest.mode === 'SECRET_TIMED'">
                @if (quest.mode === 'SECRET_TIMED') {
                  Segreta · {{ quest.durationMinutes }} min
                } @else {
                  Ordinaria
                }
              </span>
              <span class="badge" [class.unavailable]="quest.availability === 'UNAVAILABLE'">
                {{ quest.availability === 'AVAILABLE' ? 'Disponibile' : 'Non disponibile' }}
              </span>
            </div>

            <h2 class="card-title">
              <a [routerLink]="['/missioni', quest.id]">{{ quest.title }}</a>
            </h2>
            <p class="card-summary">{{ quest.summary }}</p>

            <dl class="card-meta">
              <div><dt>Autore</dt><dd>{{ quest.author.nickname }}</dd></div>
              <div><dt>Punti</dt><dd>{{ quest.points }}</dd></div>
              @if (quest.locationName) {
                <div><dt>Luogo</dt><dd>{{ quest.locationName }}</dd></div>
              }
              <div>
                <dt>Obiettivi</dt>
                <dd>
                  @if (quest.objectivesHidden) {
                    {{ quest.objectivesCount }} (svelati dopo l’accettazione)
                  } @else {
                    {{ quest.objectivesCount }}
                  }
                </dd>
              </div>
            </dl>

            <div class="card-footer">
              <a class="button-link" [routerLink]="['/missioni', quest.id]">Apri dettagli</a>
            </div>
          </article>
        } @empty {
          @if (!loading()) {
            <p class="empty-state">Nessuna missione corrisponde ai criteri selezionati.</p>
          }
        }
      </div>

      @if (totalPages() > 1) {
        <nav class="pagination" aria-label="Pagine missioni">
          <button type="button" [disabled]="loading() || page() <= 1" (click)="goToPage(page() - 1)">Precedente</button>
          <span>Pagina {{ page() }} di {{ totalPages() }}</span>
          <button type="button" [disabled]="loading() || page() >= totalPages()" (click)="goToPage(page() + 1)">Successiva</button>
        </nav>
      }
    </section>
  `
})
export class QuestsListPage implements OnInit {
  private readonly questService = inject(QuestService);
  protected readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly quests = signal<QuestItem[]>([]);
  protected readonly categories = signal<string[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly pageSize = 10;
  protected readonly loading = signal(false);

  protected readonly keyword = signal('');
  protected readonly category = signal('');
  protected readonly availability = signal<AvailabilityFilter>('AVAILABLE');
  protected readonly mode = signal<QuestMode | 'ALL'>('ALL');
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const q = params.get('q') ?? '';
        const cat = params.get('category') ?? '';
        const rawAvailability = (params.get('availability') ?? 'AVAILABLE').toUpperCase();
        const avail: AvailabilityFilter =
          rawAvailability === 'UNAVAILABLE' || rawAvailability === 'ALL' ? rawAvailability : 'AVAILABLE';
        const rawMode = (params.get('mode') ?? 'ALL').toUpperCase();
        const selectedMode: QuestMode | 'ALL' =
          rawMode === 'ORDINARY' || rawMode === 'SECRET_TIMED' ? rawMode : 'ALL';
        const parsedPage = Number(params.get('page') ?? 1);
        const safePage = Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

        this.keyword.set(q);
        this.category.set(cat);
        this.availability.set(avail);
        this.mode.set(selectedMode);
        this.page.set(safePage);

        this.loadQuests(q, cat, avail, selectedMode, safePage);
      });
  }

  protected applyFilters(event: Event): void {
    event.preventDefault();
    this.feedback.clear();
    this.updateQueryParams(1);
  }

  protected resetFilters(): void {
    this.feedback.clear();
    this.keyword.set('');
    this.category.set('');
    this.availability.set('AVAILABLE');
    this.mode.set('ALL');
    void this.router.navigate(['/missioni']);
  }

  protected goToPage(nextPage: number): void {
    this.updateQueryParams(nextPage);
  }

  private updateQueryParams(page: number): void {
    const queryParams: Params = {};
    if (this.keyword().trim()) queryParams['q'] = this.keyword().trim();
    if (this.category().trim()) queryParams['category'] = this.category().trim();
    if (this.availability() !== 'AVAILABLE') queryParams['availability'] = this.availability();
    if (this.mode() !== 'ALL') queryParams['mode'] = this.mode();
    if (page > 1) queryParams['page'] = page;
    void this.router.navigate(['/missioni'], { queryParams });
  }

  private loadQuests(
    q: string,
    category: string,
    availability: AvailabilityFilter,
    mode: QuestMode | 'ALL',
    page: number
  ): void {
    this.loading.set(true);
    this.questService.listPublic({ q, category, availability, mode, page, pageSize: this.pageSize }).subscribe({
      next: (result) => {
        this.quests.set(result.quests);
        this.total.set(result.total);
        this.page.set(result.page);
        this.categories.set(result.categories);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.feedback.showHttpError(error);
      }
    });
  }
}
