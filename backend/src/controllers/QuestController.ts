import { Request, Response } from 'express';
import { User } from '../models';
import { QuestService } from '../services/QuestService';

function readQueryString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function readOptionalNumber(value: unknown, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  return Number(value);
}

function readParamId(value: string | undefined): number {
  if (!value || !/^\d+$/.test(value)) return Number.NaN;
  return Number(value);
}

export class QuestController {
  constructor(private readonly quests: QuestService) {}

  listPublic = async (request: Request, response: Response): Promise<void> => {
    const result = await this.quests.listPublicQuests({
      q: readQueryString(request.query.q),
      category: readQueryString(request.query.category),
      availability: readQueryString(request.query.availability),
      mode: readQueryString(request.query.mode),
      page: readOptionalNumber(request.query.page, 1),
      pageSize: readOptionalNumber(request.query.pageSize, 10)
    });
    response.json(result);
  };

  listMine = async (request: Request, response: Response): Promise<void> => {
    const result = await this.quests.listAuthorQuests(response.locals.user as User, {
      status: readQueryString(request.query.status),
      page: readOptionalNumber(request.query.page, 1),
      pageSize: readOptionalNumber(request.query.pageSize, 20)
    });
    response.json(result);
  };

  detail = async (request: Request, response: Response): Promise<void> => {
    const quest = await this.quests.getQuestById(
      readParamId(request.params.id),
      response.locals.user as User | undefined
    );
    response.json({ quest });
  };

  create = async (request: Request, response: Response): Promise<void> => {
    const quest = await this.quests.createQuest(response.locals.user as User, request.body);
    response.status(201).json({ quest });
  };

  update = async (request: Request, response: Response): Promise<void> => {
    const quest = await this.quests.updateQuest(
      response.locals.user as User,
      readParamId(request.params.id),
      request.body
    );
    response.json({ quest });
  };

  publish = async (request: Request, response: Response): Promise<void> => {
    const quest = await this.quests.publishQuest(
      response.locals.user as User,
      readParamId(request.params.id)
    );
    response.json({ quest });
  };

  archive = async (request: Request, response: Response): Promise<void> => {
    const quest = await this.quests.archiveQuest(
      response.locals.user as User,
      readParamId(request.params.id)
    );
    response.json({ quest });
  };
}
