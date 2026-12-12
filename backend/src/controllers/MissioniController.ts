import { Request, Response } from 'express';
import { Utente } from '../models';
import { MissioniService } from '../services/MissioniService';

function leggiParametro(valore: unknown): string | undefined {
  return typeof valore === 'string' ? valore : undefined;
}

function leggiNumero(valore: unknown, fallback: number): number {
  if (valore === undefined || valore === '') return fallback;
  return Number(valore);
}

function leggiId(valore: string | undefined): number {
  if (!valore || !/^\d+$/.test(valore)) return Number.NaN;
  return Number(valore);
}

export class MissioniController {
  constructor(private readonly missioniService: MissioniService) {}

  elencaPubbliche = async (request: Request, response: Response): Promise<void> => {
    const risultato = await this.missioniService.elencaMissioniPubbliche({
      q: leggiParametro(request.query.q),
      category: leggiParametro(request.query.category),
      availability: leggiParametro(request.query.availability),
      mode: leggiParametro(request.query.mode),
      page: leggiNumero(request.query.page, 1),
      pageSize: leggiNumero(request.query.pageSize, 10)
    });
    response.json(risultato);
  };

  elencaMie = async (request: Request, response: Response): Promise<void> => {
    const risultato = await this.missioniService.elencaMieMissioni(response.locals.user as Utente, {
      status: leggiParametro(request.query.status),
      page: leggiNumero(request.query.page, 1),
      pageSize: leggiNumero(request.query.pageSize, 20)
    });
    response.json(risultato);
  };

  dettaglio = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.trovaMissione(
      leggiId(request.params.id),
      response.locals.user as Utente | undefined
    );
    response.json({ quest: missione });
  };

  crea = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.creaMissione(response.locals.user as Utente, request.body);
    response.status(201).json({ quest: missione });
  };

  accetta = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.accettaMissione(
      response.locals.user as Utente,
      leggiId(request.params.id),
      request.body
    );
    response.json({ quest: missione });
  };

  aggiorna = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.aggiornaMissione(
      response.locals.user as Utente,
      leggiId(request.params.id),
      request.body
    );
    response.json({ quest: missione });
  };

  pubblica = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.pubblicaMissione(
      response.locals.user as Utente,
      leggiId(request.params.id)
    );
    response.json({ quest: missione });
  };

  archivia = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.archiviaMissione(
      response.locals.user as Utente,
      leggiId(request.params.id)
    );
    response.json({ quest: missione });
  };
}
