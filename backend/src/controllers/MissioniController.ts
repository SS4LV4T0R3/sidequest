import { Request, Response } from 'express';
import { Utente } from '../models';
import { ErroreMissione, MissioniService } from '../services/MissioniService';
import { leggiIntero } from '../middleware/richiesteApi';

function leggiParametro(valore: unknown): string | undefined {
  if (valore === undefined || typeof valore === 'string') return valore;
  throw new ErroreMissione(400, 'INVALID_INPUT', 'Indica un solo valore per ciascun filtro.');
}

export class MissioniController {
  constructor(private readonly missioniService: MissioniService) {}

  elencaPubbliche = async (request: Request, response: Response): Promise<void> => {
    const risultato = await this.missioniService.elencaMissioniPubbliche({
      q: leggiParametro(request.query.q),
      category: leggiParametro(request.query.category),
      availability: leggiParametro(request.query.availability),
      mode: leggiParametro(request.query.mode),
      page: leggiIntero(request.query.page ?? '1'),
      pageSize: leggiIntero(request.query.pageSize ?? '10')
    });
    response.json(risultato);
  };

  elencaMie = async (request: Request, response: Response): Promise<void> => {
    const risultato = await this.missioniService.elencaMieMissioni(response.locals.user as Utente, {
      status: leggiParametro(request.query.status),
      page: leggiIntero(request.query.page ?? '1'),
      pageSize: leggiIntero(request.query.pageSize ?? '20')
    });
    response.json(risultato);
  };

  dettaglio = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.trovaMissione(
      leggiIntero(request.params.id),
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
      leggiIntero(request.params.id),
      request.body
    );
    response.json({ quest: missione });
  };

  aggiorna = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.aggiornaMissione(
      response.locals.user as Utente,
      leggiIntero(request.params.id),
      request.body
    );
    response.json({ quest: missione });
  };

  pubblica = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.pubblicaMissione(
      response.locals.user as Utente,
      leggiIntero(request.params.id),
      request.body
    );
    response.json({ quest: missione });
  };

  archivia = async (request: Request, response: Response): Promise<void> => {
    const missione = await this.missioniService.archiviaMissione(
      response.locals.user as Utente,
      leggiIntero(request.params.id),
      request.body
    );
    response.json({ quest: missione });
  };
}
