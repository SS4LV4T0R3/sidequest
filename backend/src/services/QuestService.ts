import { col, fn, Op, Transaction, WhereOptions } from 'sequelize';
import { sequelize } from '../config/database';
import { Objective, Participation, Quest, QuestMode, QuestStatus, User } from '../models';

const transactionOptions = { type: Transaction.TYPES.IMMEDIATE };
const MAX_DURATION_MINUTES = 1440;
const MIN_POINTS = 10;
const MAX_POINTS = 1000;
const MAX_OBJECTIVES = 20;
const MAX_PAGE_SIZE = 50;

const QUEST_WRITE_KEYS = [
  'title', 'summary', 'category', 'mode', 'durationMinutes',
  'latitude', 'longitude', 'locationName', 'participationConditions', 'points', 'objectives'
];

export type QuestAvailability = 'AVAILABLE' | 'UNAVAILABLE';
export type AvailabilityFilter = QuestAvailability | 'ALL';
export type ModeFilter = QuestMode | 'ALL';

export interface ObjectiveInput {
  title: string;
  description: string;
}

export interface CreateQuestInput {
  title: string;
  summary: string;
  category: string;
  mode: QuestMode;
  durationMinutes?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  locationName?: string | null;
  participationConditions?: string | null;
  points?: number;
  objectives?: ObjectiveInput[];
}

export interface PublicQuestFilters {
  q?: string;
  category?: string;
  availability?: string;
  mode?: string;
  page?: number;
  pageSize?: number;
}

export interface MyQuestFilters {
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface ObjectiveView {
  id: number;
  title: string;
  description: string;
  orderIndex: number;
}

export interface QuestView {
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
  objectives: ObjectiveView[];
  participantsCount?: number;
  canEdit?: boolean;
  createdAt: string;
  updatedAt: string;
}

export class QuestError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function invalid(message: string): never {
  throw new QuestError(400, 'INVALID_INPUT', message);
}

function readObject(input: unknown, allowedKeys: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    invalid('Dati della richiesta non validi.');
  }
  const data = input as Record<string, unknown>;
  for (const key of Object.keys(data)) {
    if (!allowedKeys.includes(key)) {
      invalid(`Campo non consentito: ${key}.`);
    }
  }
  return data;
}

function readRequiredText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string') invalid(`${label} obbligatorio.`);
  const trimmed = value.trim();
  const length = [...trimmed].length;
  if (length < 1 || length > maxLength) {
    invalid(`${label} deve contenere da 1 a ${maxLength} caratteri.`);
  }
  return trimmed;
}

function readOptionalText(value: unknown, label: string, maxLength: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') invalid(`${label} non valido.`);
  const trimmed = value.trim();
  if ([...trimmed].length > maxLength) {
    invalid(`${label} può contenere al massimo ${maxLength} caratteri.`);
  }
  return trimmed || null;
}

function readMode(value: unknown): QuestMode {
  if (value === 'ORDINARY' || value === 'SECRET_TIMED') return value;
  invalid('Modalità non valida: scegliere ORDINARY o SECRET_TIMED.');
}

function readDurationMinutes(mode: QuestMode, value: unknown): number | null {
  if (mode === 'ORDINARY') {
    if (value === undefined || value === null) return null;
    invalid('Una missione ordinaria non può avere una durata.');
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > MAX_DURATION_MINUTES) {
    invalid(`La durata di una missione segreta a tempo deve essere un intero tra 1 e ${MAX_DURATION_MINUTES} minuti.`);
  }
  return value;
}

function readCoordinate(value: unknown, label: string, min: number, max: number): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    invalid(`${label} deve essere un numero compreso tra ${min} e ${max}.`);
  }
  return value;
}

function readCoordinates(latValue: unknown, lngValue: unknown): { latitude: number | null; longitude: number | null } {
  const latitude = readCoordinate(latValue, 'Latitudine', -90, 90);
  const longitude = readCoordinate(lngValue, 'Longitudine', -180, 180);
  if ((latitude !== null) !== (longitude !== null)) {
    invalid('Latitudine e longitudine devono essere indicate entrambe o entrambe assenti.');
  }
  return { latitude, longitude };
}

function readPoints(value: unknown): number {
  if (value === undefined) return 100;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < MIN_POINTS || value > MAX_POINTS) {
    invalid(`Il punteggio deve essere un intero tra ${MIN_POINTS} e ${MAX_POINTS}.`);
  }
  return value;
}

function readObjectives(value: unknown): ObjectiveInput[] {
  if (!Array.isArray(value)) invalid('Gli obiettivi devono essere un elenco.');
  if (value.length > MAX_OBJECTIVES) invalid(`Una missione può avere al massimo ${MAX_OBJECTIVES} obiettivi.`);
  return value.map((item, index) => {
    const data = readObject(item, ['title', 'description']);
    return {
      title: readRequiredText(data.title, `Titolo obiettivo ${index + 1}`, 120),
      description: readRequiredText(data.description, `Descrizione obiettivo ${index + 1}`, 1000)
    };
  });
}

function readQuestId(questId: number): number {
  if (!Number.isSafeInteger(questId) || questId < 1) {
    invalid('Identificativo missione non valido.');
  }
  return questId;
}

function readPagination(page: number, pageSize: number): { page: number; pageSize: number } {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize)
    || pageSize < 1 || pageSize > MAX_PAGE_SIZE || !Number.isSafeInteger((page - 1) * pageSize)) {
    invalid(`Paginazione non valida: page positiva e pageSize tra 1 e ${MAX_PAGE_SIZE}.`);
  }
  return { page, pageSize };
}

function questAvailability(status: QuestStatus): QuestAvailability | null {
  if (status === 'PUBLISHED') return 'AVAILABLE';
  if (status === 'ARCHIVED') return 'UNAVAILABLE';
  return null;
}

function serializeQuest(
  quest: Quest,
  author: { id: number; nickname: string },
  objectives: Objective[],
  isAuthor: boolean,
  participantsCount?: number
): QuestView {
  const hideObjectives = quest.mode === 'SECRET_TIMED' && !isAuthor;
  const serializedObjectives: ObjectiveView[] = hideObjectives
    ? []
    : objectives.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      orderIndex: item.orderIndex
    }));

  const view: QuestView = {
    id: quest.id,
    authorId: quest.authorId,
    author,
    title: quest.title,
    summary: quest.summary,
    category: quest.category,
    mode: quest.mode,
    durationMinutes: quest.durationMinutes ?? null,
    latitude: quest.latitude ?? null,
    longitude: quest.longitude ?? null,
    locationName: quest.locationName ?? null,
    participationConditions: quest.participationConditions ?? null,
    points: quest.points,
    status: quest.status,
    availability: questAvailability(quest.status),
    objectivesCount: objectives.length,
    objectivesHidden: hideObjectives,
    objectives: serializedObjectives,
    createdAt: quest.createdAt.toISOString(),
    updatedAt: quest.updatedAt.toISOString()
  };

  if (isAuthor && participantsCount !== undefined) {
    view.participantsCount = participantsCount;
    view.canEdit = quest.status !== 'ARCHIVED' && participantsCount === 0;
  }

  return view;
}

function parseAvailabilityStatuses(raw?: string): QuestStatus[] {
  const availability = (raw ?? 'AVAILABLE').toUpperCase();
  if (availability === 'AVAILABLE') return ['PUBLISHED'];
  if (availability === 'UNAVAILABLE') return ['ARCHIVED'];
  if (availability === 'ALL') return ['PUBLISHED', 'ARCHIVED'];
  invalid('Filtro disponibilità non valido: scegliere AVAILABLE, UNAVAILABLE o ALL.');
}

function parseModeFilter(raw?: string): QuestMode | null {
  if (!raw) return null;
  const mode = raw.toUpperCase();
  if (mode === 'ALL') return null;
  if (mode === 'ORDINARY' || mode === 'SECRET_TIMED') return mode;
  invalid('Filtro modalità non valido: scegliere ORDINARY, SECRET_TIMED o ALL.');
}

function buildKeywordCondition(raw?: string): WhereOptions | null {
  if (raw === undefined) return null;
  const keyword = raw.trim();
  if ([...keyword].length > 100) invalid('Testo di ricerca troppo lungo (massimo 100 caratteri).');
  if (!keyword) return null;
  const needle = keyword.toLowerCase();
  // INSTR evita problemi con caratteri jolly LIKE mantenendo la query parametrizzata.
  return {
    [Op.or]: [
      sequelize.where(fn('INSTR', fn('LOWER', fn('COALESCE', col('Quest.title'), '')), needle), { [Op.gt]: 0 }),
      sequelize.where(fn('INSTR', fn('LOWER', fn('COALESCE', col('Quest.summary'), '')), needle), { [Op.gt]: 0 }),
      sequelize.where(fn('INSTR', fn('LOWER', fn('COALESCE', col('Quest.category'), '')), needle), { [Op.gt]: 0 }),
      sequelize.where(fn('INSTR', fn('LOWER', fn('COALESCE', col('Quest.locationName'), '')), needle), { [Op.gt]: 0 })
    ]
  };
}

function buildCategoryCondition(raw?: string): WhereOptions | null {
  if (raw === undefined) return null;
  const category = raw.trim();
  if ([...category].length > 50) invalid('Filtro categoria troppo lungo.');
  if (!category) return null;
  return sequelize.where(fn('LOWER', col('Quest.category')), category.toLowerCase());
}

function buildPublicWhere(filters: PublicQuestFilters): WhereOptions {
  const conditions: WhereOptions[] = [{ status: { [Op.in]: parseAvailabilityStatuses(filters.availability) } }];
  const mode = parseModeFilter(filters.mode);
  if (mode) conditions.push({ mode });
  const categoryCondition = buildCategoryCondition(filters.category);
  if (categoryCondition) conditions.push(categoryCondition);
  const keywordCondition = buildKeywordCondition(filters.q);
  if (keywordCondition) conditions.push(keywordCondition);
  return { [Op.and]: conditions };
}

export class QuestService {
  async createQuest(author: User, input: unknown): Promise<QuestView> {
    const data = readObject(input, QUEST_WRITE_KEYS);
    const title = readRequiredText(data.title, 'Titolo', 120);
    const summary = readRequiredText(data.summary, 'Presentazione', 2000);
    const category = readRequiredText(data.category, 'Categoria', 50);
    const mode = readMode(data.mode);
    const durationMinutes = readDurationMinutes(mode, data.durationMinutes);
    const { latitude, longitude } = readCoordinates(data.latitude, data.longitude);
    const locationName = readOptionalText(data.locationName, 'Luogo', 120);
    const participationConditions = readOptionalText(data.participationConditions, 'Condizioni di partecipazione', 500);
    const points = readPoints(data.points);
    const objectivesInput = data.objectives === undefined ? [] : readObjectives(data.objectives);

    const { quest, objectives } = await sequelize.transaction(transactionOptions, async (transaction) => {
      const createdQuest = await Quest.create({
        authorId: author.id,
        title,
        summary,
        category,
        mode,
        durationMinutes,
        latitude,
        longitude,
        locationName,
        participationConditions,
        points,
        status: 'DRAFT'
      }, { transaction });

      const createdObjectives = objectivesInput.length
        ? await Objective.bulkCreate(
          objectivesInput.map((item, index) => ({
            questId: createdQuest.id,
            title: item.title,
            description: item.description,
            orderIndex: index + 1
          })),
          { transaction }
        )
        : [];

      return { quest: createdQuest, objectives: createdObjectives };
    });

    return serializeQuest(quest, { id: author.id, nickname: author.nickname }, objectives, true, 0);
  }

  async listPublicQuests(filters: PublicQuestFilters = {}) {
    const { page, pageSize } = readPagination(filters.page ?? 1, filters.pageSize ?? 10);
    const where = buildPublicWhere(filters);

    const { rows, count } = await Quest.findAndCountAll({
      where,
      include: [{ model: User, as: 'author', attributes: ['id', 'nickname'], required: true }],
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });

    const objectivesByQuest = await this.loadObjectivesMap(rows.map((item) => item.id));
    const categoryRows = await Quest.findAll({
      attributes: ['category'],
      where: { status: { [Op.in]: ['PUBLISHED', 'ARCHIVED'] } },
      group: ['category'],
      order: [['category', 'ASC']]
    });

    return {
      quests: rows.map((quest) => {
        const author = quest.get('author') as User;
        return serializeQuest(
          quest,
          { id: author.id, nickname: author.nickname },
          objectivesByQuest.get(quest.id) ?? [],
          false
        );
      }),
      total: count,
      page,
      pageSize,
      categories: categoryRows.map((item) => item.category)
    };
  }

  async listAuthorQuests(author: User, filters: MyQuestFilters = {}) {
    const { page, pageSize } = readPagination(filters.page ?? 1, filters.pageSize ?? 20);
    const where: WhereOptions = { authorId: author.id };

    if (filters.status !== undefined && filters.status !== '') {
      const status = filters.status.toUpperCase();
      if (status !== 'ALL' && status !== 'DRAFT' && status !== 'PUBLISHED' && status !== 'ARCHIVED') {
        invalid('Filtro stato non valido: scegliere DRAFT, PUBLISHED, ARCHIVED o ALL.');
      }
      if (status !== 'ALL') {
        Object.assign(where, { status });
      }
    }

    const { rows, count } = await Quest.findAndCountAll({
      where,
      order: [['updatedAt', 'DESC'], ['id', 'DESC']],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });

    const questIds = rows.map((item) => item.id);
    const [objectivesByQuest, participantsByQuest] = await Promise.all([
      this.loadObjectivesMap(questIds),
      this.loadParticipantsCountMap(questIds)
    ]);

    return {
      quests: rows.map((quest) => serializeQuest(
        quest,
        { id: author.id, nickname: author.nickname },
        objectivesByQuest.get(quest.id) ?? [],
        true,
        participantsByQuest.get(quest.id) ?? 0
      )),
      total: count,
      page,
      pageSize
    };
  }

  async getQuestById(questId: number, requester?: User): Promise<QuestView> {
    const id = readQuestId(questId);
    const quest = await Quest.findByPk(id, {
      include: [{ model: User, as: 'author', attributes: ['id', 'nickname'], required: true }]
    });
    if (!quest) {
      throw new QuestError(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
    }

    const isAuthor = requester !== undefined && requester.id === quest.authorId;
    if (quest.status === 'DRAFT' && !isAuthor) {
      throw new QuestError(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
    }

    const objectives = await Objective.findAll({
      where: { questId: quest.id },
      order: [['orderIndex', 'ASC'], ['id', 'ASC']]
    });
    const participantsCount = isAuthor
      ? await Participation.count({ where: { questId: quest.id } })
      : undefined;
    const author = quest.get('author') as User;

    return serializeQuest(
      quest,
      { id: author.id, nickname: author.nickname },
      objectives,
      isAuthor,
      participantsCount
    );
  }

  async updateQuest(author: User, questId: number, input: unknown): Promise<QuestView> {
    const id = readQuestId(questId);
    const data = readObject(input, QUEST_WRITE_KEYS);
    if (!Object.keys(data).length) {
      invalid('Indicare almeno un campo da modificare.');
    }
    const objectivesInput = data.objectives === undefined ? undefined : readObjectives(data.objectives);

    const { quest, objectives } = await sequelize.transaction(transactionOptions, async (transaction) => {
      const existing = await this.requireOwnedQuest(id, author.id, transaction);
      if (existing.status === 'ARCHIVED') {
        throw new QuestError(409, 'QUEST_ARCHIVED', 'Una missione archiviata non può essere modificata.');
      }

      const participantsCount = await Participation.count({ where: { questId: existing.id }, transaction });
      if (participantsCount > 0) {
        throw new QuestError(
          409,
          'QUEST_HAS_PARTICIPANTS',
          'La missione non può essere modificata perché ha già partecipanti.'
        );
      }

      if (existing.status === 'PUBLISHED' && objectivesInput !== undefined && objectivesInput.length === 0) {
        invalid('Una missione pubblicata deve contenere almeno un obiettivo.');
      }

      const updates = this.buildUpdates(existing, data);
      await existing.update(updates, { transaction });

      let savedObjectives: Objective[];
      if (objectivesInput !== undefined) {
        await Objective.destroy({ where: { questId: existing.id }, transaction });
        savedObjectives = objectivesInput.length
          ? await Objective.bulkCreate(
            objectivesInput.map((item, index) => ({
              questId: existing.id,
              title: item.title,
              description: item.description,
              orderIndex: index + 1
            })),
            { transaction }
          )
          : [];
      } else {
        savedObjectives = await Objective.findAll({
          where: { questId: existing.id },
          order: [['orderIndex', 'ASC'], ['id', 'ASC']],
          transaction
        });
      }

      return { quest: existing, objectives: savedObjectives };
    });

    return serializeQuest(quest, { id: author.id, nickname: author.nickname }, objectives, true, 0);
  }

  async publishQuest(author: User, questId: number): Promise<QuestView> {
    const id = readQuestId(questId);

    const { quest, objectives, participantsCount } = await sequelize.transaction(transactionOptions, async (transaction) => {
      const existing = await this.requireOwnedQuest(id, author.id, transaction);
      if (existing.status !== 'DRAFT') {
        throw new QuestError(409, 'INVALID_QUEST_STATE', 'Solo una bozza può essere pubblicata.');
      }

      readRequiredText(existing.title, 'Titolo', 120);
      readRequiredText(existing.summary, 'Presentazione', 2000);
      readRequiredText(existing.category, 'Categoria', 50);
      readMode(existing.mode);
      readDurationMinutes(existing.mode, existing.durationMinutes);
      readCoordinates(existing.latitude, existing.longitude);

      const savedObjectives = await Objective.findAll({
        where: { questId: existing.id },
        order: [['orderIndex', 'ASC'], ['id', 'ASC']],
        transaction
      });
      if (savedObjectives.length === 0) {
        throw new QuestError(400, 'INCOMPLETE_QUEST', 'Per pubblicare la missione aggiungi almeno un obiettivo.');
      }

      await existing.update({ status: 'PUBLISHED' }, { transaction });
      const count = await Participation.count({ where: { questId: existing.id }, transaction });
      return { quest: existing, objectives: savedObjectives, participantsCount: count };
    });

    return serializeQuest(quest, { id: author.id, nickname: author.nickname }, objectives, true, participantsCount);
  }

  async archiveQuest(author: User, questId: number): Promise<QuestView> {
    const id = readQuestId(questId);

    const { quest, objectives, participantsCount } = await sequelize.transaction(transactionOptions, async (transaction) => {
      const existing = await this.requireOwnedQuest(id, author.id, transaction);
      if (existing.status !== 'PUBLISHED') {
        throw new QuestError(409, 'INVALID_QUEST_STATE', 'Solo una missione pubblicata può essere archiviata.');
      }

      await existing.update({ status: 'ARCHIVED' }, { transaction });
      const savedObjectives = await Objective.findAll({
        where: { questId: existing.id },
        order: [['orderIndex', 'ASC'], ['id', 'ASC']],
        transaction
      });
      const count = await Participation.count({ where: { questId: existing.id }, transaction });
      return { quest: existing, objectives: savedObjectives, participantsCount: count };
    });

    return serializeQuest(quest, { id: author.id, nickname: author.nickname }, objectives, true, participantsCount);
  }

  private async requireOwnedQuest(questId: number, authorId: number, transaction: Transaction): Promise<Quest> {
    const quest = await Quest.findByPk(questId, { transaction });
    if (!quest) {
      throw new QuestError(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
    }
    if (quest.authorId !== authorId) {
      throw new QuestError(403, 'FORBIDDEN', 'Solo l’autore può gestire questa missione.');
    }
    return quest;
  }

  private buildUpdates(existing: Quest, data: Record<string, unknown>): Partial<Quest> {
    const updates: Partial<Quest> = {};
    if (data.title !== undefined) updates.title = readRequiredText(data.title, 'Titolo', 120);
    if (data.summary !== undefined) updates.summary = readRequiredText(data.summary, 'Presentazione', 2000);
    if (data.category !== undefined) updates.category = readRequiredText(data.category, 'Categoria', 50);
    if (data.locationName !== undefined) updates.locationName = readOptionalText(data.locationName, 'Luogo', 120);
    if (data.participationConditions !== undefined) {
      updates.participationConditions = readOptionalText(
        data.participationConditions,
        'Condizioni di partecipazione',
        500
      );
    }
    if (data.points !== undefined) updates.points = readPoints(data.points);
    this.applyModeUpdates(existing, data, updates);
    this.applyCoordinateUpdates(existing, data, updates);
    return updates;
  }

  private applyModeUpdates(existing: Quest, data: Record<string, unknown>, updates: Partial<Quest>): void {
    const nextMode = data.mode === undefined ? existing.mode : readMode(data.mode);
    if (data.mode !== undefined) updates.mode = nextMode;
    if (data.mode === undefined && data.durationMinutes === undefined) return;
    let nextDuration: unknown = existing.durationMinutes;
    if (data.durationMinutes !== undefined) {
      nextDuration = data.durationMinutes;
    } else if (nextMode === 'ORDINARY') {
      nextDuration = null;
    }
    updates.durationMinutes = readDurationMinutes(nextMode, nextDuration);
  }

  private applyCoordinateUpdates(existing: Quest, data: Record<string, unknown>, updates: Partial<Quest>): void {
    if (data.latitude === undefined && data.longitude === undefined) return;
    const nextLat = data.latitude === undefined ? existing.latitude : data.latitude;
    const nextLng = data.longitude === undefined ? existing.longitude : data.longitude;
    const coords = readCoordinates(nextLat, nextLng);
    updates.latitude = coords.latitude;
    updates.longitude = coords.longitude;
  }

  private async loadObjectivesMap(questIds: number[]): Promise<Map<number, Objective[]>> {
    const map = new Map<number, Objective[]>();
    if (!questIds.length) return map;
    const rows = await Objective.findAll({
      where: { questId: { [Op.in]: questIds } },
      order: [['orderIndex', 'ASC'], ['id', 'ASC']]
    });
    for (const row of rows) {
      const list = map.get(row.questId) ?? [];
      list.push(row);
      map.set(row.questId, list);
    }
    return map;
  }

  private async loadParticipantsCountMap(questIds: number[]): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (!questIds.length) return map;
    const rows = await Participation.findAll({
      attributes: ['questId', [fn('COUNT', col('id')), 'count']],
      where: { questId: { [Op.in]: questIds } },
      group: ['questId']
    });
    for (const row of rows) {
      map.set(row.questId, Number(row.get('count')));
    }
    return map;
  }
}
