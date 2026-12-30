import { Request, Response } from 'express';
import { Utente } from '../models';
import { AccountService, DURATA_SESSIONE_MS, profiloUtente } from '../services/AccountService';
import { nomeCookie, opzioniCookie, leggiToken } from '../middleware/autenticazione';
import { leggiIntero } from '../middleware/richiesteApi';

export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  registra = async (request: Request, response: Response): Promise<void> => {
    const utente = await this.accountService.creaUtente(request.body);
    response.status(201).json({ user: profiloUtente(utente) });
  };

  accedi = async (request: Request, response: Response): Promise<void> => {
    const risultato = await this.accountService.accedi(request.body, leggiToken(request));
    response.cookie(nomeCookie, risultato.token, {
      ...opzioniCookie, maxAge: DURATA_SESSIONE_MS, expires: risultato.expiresAt
    });
    response.json({ user: risultato.user });
  };

  esci = async (request: Request, response: Response): Promise<void> => {
    await this.accountService.esci(leggiToken(request));
    response.clearCookie(nomeCookie, opzioniCookie);
    response.sendStatus(204);
  };

  leggiProfilo = (_request: Request, response: Response): void => {
    const utente: Utente | undefined = response.locals.user;
    response.json({ user: utente ? profiloUtente(utente) : null });
  };

  aggiornaProfilo = async (request: Request, response: Response): Promise<void> => {
    const utente = await this.accountService.aggiornaProfilo(response.locals.user as Utente, request.body);
    response.json({ user: profiloUtente(utente) });
  };

  elencaUtenti = async (request: Request, response: Response): Promise<void> => {
    const pagina = leggiIntero(request.query.page ?? '1');
    const dimensione = leggiIntero(request.query.pageSize ?? '20');
    const risultato = await this.accountService.elencaUtenti(pagina, dimensione);
    response.json(risultato);
  };

  cambiaStato = async (request: Request, response: Response): Promise<void> => {
    const utente = await this.accountService.cambiaStato(leggiIntero(request.params.id), request.body);
    response.json({ user: profiloUtente(utente) });
  };
}
