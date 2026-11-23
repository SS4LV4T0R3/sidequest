import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStateService } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';
import { CreateQuestPayload, QuestMode, QuestObjectiveInput, QuestService } from '../quest.service';

interface EditableObjective extends QuestObjectiveInput {
  localId: number;
}

@Component({
  selector: 'app-quest-form-page',
  imports: [RouterLink],
  template: `
    <section class="panel form-panel" aria-labelledby="quest-form-title">
      <div class="breadcrumb">
        <a class="text-link" [routerLink]="editingId() ? ['/missioni', editingId()] : '/missioni'">
          ← {{ editingId() ? 'Torna al dettaglio' : 'Torna alle missioni' }}
        </a>
      </div>

      <h1 id="quest-form-title">{{ editingId() ? 'Modifica missione' : 'Nuova missione' }}</h1>
      <p class="subtitle">
        @if (editingId()) {
          Aggiorna i dettagli e gli obiettivi della missione finché non ha partecipanti.
        } @else {
          La missione viene salvata come bozza privata. Potrai pubblicarla dopo aver aggiunto almeno un obiettivo.
        }
      </p>

      @if (loading()) {
        <p>Caricamento dati della missione…</p>
      } @else {
        <form (submit)="submit($event)">
          <label for="quest-title">Titolo</label>
          <input
            id="quest-title"
            name="title"
            type="text"
            maxlength="120"
            required
            [value]="title()"
            (input)="title.set($any($event.target).value)"
          >

          <label for="quest-summary">Presentazione</label>
          <textarea
            id="quest-summary"
            name="summary"
            rows="4"
            maxlength="2000"
            required
            [value]="summary()"
            (input)="summary.set($any($event.target).value)"
          ></textarea>
          <small>Visibile nell’elenco pubblico anche per le missioni segrete a tempo.</small>

          <div class="form-row">
            <div class="field">
              <label for="quest-category">Categoria</label>
              <input
                id="quest-category"
                name="category"
                type="text"
                list="quest-category-suggestions"
                maxlength="50"
                required
                [value]="category()"
                (input)="category.set($any($event.target).value)"
              >
              <datalist id="quest-category-suggestions">
                <option value="Esplorazione"></option>
                <option value="Fotografia"></option>
                <option value="Cultura"></option>
                <option value="Enigma"></option>
                <option value="Creatività"></option>
                <option value="Natura"></option>
              </datalist>
            </div>

            <div class="field">
              <label for="quest-points">Punteggio</label>
              <input
                id="quest-points"
                name="points"
                type="number"
                min="10"
                max="1000"
                step="1"
                required
                [value]="points()"
                (input)="points.set($any($event.target).value)"
              >
            </div>
          </div>

          <div class="form-row">
            <div class="field">
              <label for="quest-mode">Modalità</label>
              <select
                id="quest-mode"
                name="mode"
                [value]="mode()"
                (change)="onModeChange($any($event.target).value)"
              >
                <option value="ORDINARY">Ordinaria</option>
                <option value="SECRET_TIMED">Segreta a tempo</option>
              </select>
            </div>

            @if (mode() === 'SECRET_TIMED') {
              <div class="field">
                <label for="quest-duration">Durata (minuti)</label>
                <input
                  id="quest-duration"
                  name="durationMinutes"
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  required
                  [value]="durationMinutes()"
                  (input)="durationMinutes.set($any($event.target).value)"
                >
                <small>Intero tra 1 e 1440 minuti.</small>
              </div>
            }
          </div>

          <label for="quest-location">Luogo <span class="optional">(facoltativo)</span></label>
          <input
            id="quest-location"
            name="locationName"
            type="text"
            maxlength="120"
            placeholder="Es. Centro storico di Napoli"
            [value]="locationName()"
            (input)="locationName.set($any($event.target).value)"
          >

          <div class="form-row">
            <div class="field">
              <label for="quest-lat">Latitudine <span class="optional">(facoltativa)</span></label>
              <input
                id="quest-lat"
                name="latitude"
                type="number"
                min="-90"
                max="90"
                step="any"
                placeholder="Es. 40.8518"
                [value]="latitude()"
                (input)="latitude.set($any($event.target).value)"
              >
            </div>
            <div class="field">
              <label for="quest-lng">Longitudine <span class="optional">(facoltativa)</span></label>
              <input
                id="quest-lng"
                name="longitude"
                type="number"
                min="-180"
                max="180"
                step="any"
                placeholder="Es. 14.2681"
                [value]="longitude()"
                (input)="longitude.set($any($event.target).value)"
              >
            </div>
          </div>
          <small>Indica entrambe le coordinate o lasciale entrambe vuote (anche 0 è un valore valido).</small>

          <label for="quest-conditions">Condizioni di partecipazione <span class="optional">(facoltative)</span></label>
          <textarea
            id="quest-conditions"
            name="participationConditions"
            rows="2"
            maxlength="500"
            placeholder="Es. Smartphone con fotocamera o accesso in orario diurno"
            [value]="participationConditions()"
            (input)="participationConditions.set($any($event.target).value)"
          ></textarea>

          <fieldset class="objectives-fieldset">
            <legend>Obiettivi della missione</legend>
            <p class="subtitle">Gli obiettivi vengono salvati insieme alla missione. Per pubblicarla serve almeno un obiettivo.</p>

            @for (objective of objectives(); track objective.localId; let index = $index) {
              <div class="objective-editor">
                <div class="objective-editor-header">
                  <strong>Obiettivo {{ index + 1 }}</strong>
                  <button type="button" class="small-btn" [disabled]="busy()" (click)="removeObjective(objective.localId)">
                    Rimuovi
                  </button>
                </div>
                <label [for]="'obj-title-' + objective.localId">Titolo obiettivo</label>
                <input
                  [id]="'obj-title-' + objective.localId"
                  type="text"
                  maxlength="120"
                  required
                  [value]="objective.title"
                  (input)="updateObjective(objective.localId, 'title', $any($event.target).value)"
                >
                <label [for]="'obj-desc-' + objective.localId">Descrizione obiettivo</label>
                <textarea
                  [id]="'obj-desc-' + objective.localId"
                  rows="2"
                  maxlength="1000"
                  required
                  [value]="objective.description"
                  (input)="updateObjective(objective.localId, 'description', $any($event.target).value)"
                ></textarea>
              </div>
            } @empty {
              <p class="empty-state">Nessun obiettivo inserito.</p>
            }

            <button type="button" [disabled]="busy() || objectives().length >= 20" (click)="addObjective()">
              + Aggiungi obiettivo
            </button>
          </fieldset>

          <div class="form-actions">
            <button class="primary" type="submit" [disabled]="busy()">
              @if (busy()) {
                Attendi…
              } @else if (editingId()) {
                Salva modifiche
              } @else {
                Crea bozza missione
              }
            </button>
          </div>
        </form>
      }
    </section>
  `
})
export class QuestFormPage implements OnInit {
  private readonly questService = inject(QuestService);
  private readonly auth = inject(AuthStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly editingId = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);

  protected readonly title = signal('');
  protected readonly summary = signal('');
  protected readonly category = signal('');
  protected readonly mode = signal<QuestMode>('ORDINARY');
  protected readonly durationMinutes = signal('30');
  protected readonly points = signal('100');
  protected readonly locationName = signal('');
  protected readonly latitude = signal('');
  protected readonly longitude = signal('');
  protected readonly participationConditions = signal('');
  protected readonly objectives = signal<EditableObjective[]>([]);

  private nextObjectiveId = 1;

  ngOnInit(): void {
    const rawId = this.route.snapshot.paramMap.get('id');
    if (!rawId) {
      this.addObjective();
      return;
    }
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) {
      this.feedback.showError('Identificativo missione non valido.');
      void this.router.navigate(['/missioni']);
      return;
    }

    this.editingId.set(id);
    this.loading.set(true);
    this.questService.getById(id).subscribe({
      next: ({ quest }) => {
        const currentUser = this.auth.user();
        if (!currentUser || quest.authorId !== currentUser.id) {
          this.feedback.showError('Solo l’autore può modificare questa missione.');
          void this.router.navigate(['/missioni', id]);
          return;
        }
        if (quest.canEdit === false) {
          this.feedback.showError('Questa missione non può più essere modificata.');
          void this.router.navigate(['/missioni', id]);
          return;
        }
        this.title.set(quest.title);
        this.summary.set(quest.summary);
        this.category.set(quest.category);
        this.mode.set(quest.mode);
        this.durationMinutes.set(quest.durationMinutes !== null ? String(quest.durationMinutes) : '30');
        this.points.set(String(quest.points));
        this.locationName.set(quest.locationName ?? '');
        this.latitude.set(quest.latitude !== null ? String(quest.latitude) : '');
        this.longitude.set(quest.longitude !== null ? String(quest.longitude) : '');
        this.participationConditions.set(quest.participationConditions ?? '');
        this.objectives.set(
          quest.objectives.map((item) => ({
            localId: this.nextObjectiveId++,
            title: item.title,
            description: item.description
          }))
        );
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        if (error.status === 401) {
          this.auth.handleSessionExpired(this.router.url);
          return;
        }
        this.feedback.showHttpError(error);
        void this.router.navigate(['/missioni']);
      }
    });
  }

  protected onModeChange(value: string): void {
    this.mode.set(value === 'SECRET_TIMED' ? 'SECRET_TIMED' : 'ORDINARY');
  }

  protected addObjective(): void {
    if (this.objectives().length >= 20) return;
    this.objectives.update((list) => [...list, { localId: this.nextObjectiveId++, title: '', description: '' }]);
  }

  protected removeObjective(localId: number): void {
    this.objectives.update((list) => list.filter((item) => item.localId !== localId));
  }

  protected updateObjective(localId: number, field: 'title' | 'description', value: string): void {
    this.objectives.update((list) =>
      list.map((item) => item.localId === localId ? { ...item, [field]: value } : item)
    );
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;

    const payload = this.buildPayload();
    if (!payload) return;

    this.busy.set(true);
    this.feedback.clear();
    const id = this.editingId();
    const request$ = id ? this.questService.update(id, payload) : this.questService.create(payload);

    request$.subscribe({
      next: ({ quest }) => {
        this.busy.set(false);
        this.feedback.showSuccess(
          id ? 'Missione aggiornata con successo.' : 'Bozza della missione creata con successo.'
        );
        void this.router.navigate(['/missioni', quest.id]);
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

  private buildPayload(): CreateQuestPayload | null {
    const title = this.title().trim();
    const summary = this.summary().trim();
    const category = this.category().trim();
    if (!title || !summary || !category) {
      this.feedback.showError('Titolo, presentazione e categoria sono obbligatori.');
      return null;
    }

    const mode = this.mode();
    let durationMinutes: number | null = null;
    if (mode === 'SECRET_TIMED') {
      const rawDuration = this.durationMinutes().trim();
      const parsed = Number(rawDuration);
      if (!rawDuration || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > 1440) {
        this.feedback.showError('Indica una durata intera tra 1 e 1440 minuti per le missioni segrete.');
        return null;
      }
      durationMinutes = parsed;
    }

    const parsedPoints = Number(this.points().trim());
    if (!Number.isSafeInteger(parsedPoints) || parsedPoints < 10 || parsedPoints > 1000) {
      this.feedback.showError('Il punteggio deve essere un intero tra 10 e 1000.');
      return null;
    }

    const latRaw = this.latitude().trim();
    const lngRaw = this.longitude().trim();
    const latitude = latRaw === '' ? null : Number(latRaw);
    const longitude = lngRaw === '' ? null : Number(lngRaw);
    if ((latitude !== null) !== (longitude !== null)) {
      this.feedback.showError('Indica sia la latitudine sia la longitudine oppure lasciale entrambe vuote.');
      return null;
    }
    if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
      this.feedback.showError('La latitudine deve essere compresa tra -90 e 90.');
      return null;
    }
    if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
      this.feedback.showError('La longitudine deve essere compresa tra -180 e 180.');
      return null;
    }

    const objectives: QuestObjectiveInput[] = [];
    for (let i = 0; i < this.objectives().length; i++) {
      const item = this.objectives()[i];
      const objTitle = item.title.trim();
      const objDescription = item.description.trim();
      if (!objTitle || !objDescription) {
        this.feedback.showError(`Completa titolo e descrizione dell’obiettivo ${i + 1}.`);
        return null;
      }
      objectives.push({ title: objTitle, description: objDescription });
    }

    return {
      title,
      summary,
      category,
      mode,
      durationMinutes,
      latitude,
      longitude,
      locationName: this.locationName().trim() || null,
      participationConditions: this.participationConditions().trim() || null,
      points: parsedPoints,
      objectives
    };
  }
}
