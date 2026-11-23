import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

export type QuestMode = 'ORDINARY' | 'SECRET_TIMED';
export type QuestStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type QuestAvailability = 'AVAILABLE' | 'UNAVAILABLE';
export type AvailabilityFilter = QuestAvailability | 'ALL';

export interface QuestObjective {
  id: number;
  title: string;
  description: string;
  orderIndex: number;
}

export interface QuestObjectiveInput {
  title: string;
  description: string;
}

export interface QuestItem {
  id: number;
  authorId: number;
  author: { id: number; nickname: string };
  title: string;
  summary: string;
  category: string;
  mode: QuestMode;
  durationMinutes: number | null;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participationConditions: string | null;
  points: number;
  status: QuestStatus;
  availability: QuestAvailability | null;
  objectivesCount: number;
  objectivesHidden: boolean;
  objectives: QuestObjective[];
  participantsCount?: number;
  canEdit?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateQuestPayload {
  title: string;
  summary: string;
  category: string;
  mode: QuestMode;
  durationMinutes: number | null;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participationConditions: string | null;
  points: number;
  objectives: QuestObjectiveInput[];
}

export type UpdateQuestPayload = Partial<CreateQuestPayload>;

export interface PublicQuestQuery {
  q?: string;
  category?: string;
  availability?: AvailabilityFilter;
  mode?: QuestMode | 'ALL';
  page?: number;
  pageSize?: number;
}

export interface PublicQuestListResponse {
  quests: QuestItem[];
  total: number;
  page: number;
  pageSize: number;
  categories: string[];
}

export interface MyQuestListResponse {
  quests: QuestItem[];
  total: number;
  page: number;
  pageSize: number;
}

@Injectable({ providedIn: 'root' })
export class QuestService {
  private readonly http = inject(HttpClient);
  private readonly writeOptions = {
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  };

  listPublic(query: PublicQuestQuery = {}) {
    let params = new HttpParams();
    if (query.q?.trim()) params = params.set('q', query.q.trim());
    if (query.category?.trim()) params = params.set('category', query.category.trim());
    if (query.availability) params = params.set('availability', query.availability);
    if (query.mode && query.mode !== 'ALL') params = params.set('mode', query.mode);
    if (query.page) params = params.set('page', String(query.page));
    if (query.pageSize) params = params.set('pageSize', String(query.pageSize));
    return this.http.get<PublicQuestListResponse>('/api/quests', { params });
  }

  listMine(status = 'ALL', page = 1, pageSize = 20) {
    let params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    if (status && status !== 'ALL') params = params.set('status', status);
    return this.http.get<MyQuestListResponse>('/api/quests/mine', { params });
  }

  getById(id: number) {
    return this.http.get<{ quest: QuestItem }>(`/api/quests/${id}`);
  }

  create(payload: CreateQuestPayload) {
    return this.http.post<{ quest: QuestItem }>('/api/quests', payload, this.writeOptions);
  }

  update(id: number, payload: UpdateQuestPayload) {
    return this.http.patch<{ quest: QuestItem }>(`/api/quests/${id}`, payload, this.writeOptions);
  }

  publish(id: number) {
    return this.http.post<{ quest: QuestItem }>(`/api/quests/${id}/publish`, {}, this.writeOptions);
  }

  archive(id: number) {
    return this.http.post<{ quest: QuestItem }>(`/api/quests/${id}/archive`, {}, this.writeOptions);
  }
}
