import { CookieOptions, Request, RequestHandler } from 'express';
import { config } from '../config/environment';
import { Utente } from '../models';
import { ErroreAccount, AccountService } from '../services/AccountService';

export const nomeCookie = config.nodeEnv === 'production' ? '__Host-sidequest_session' : 'sidequest_session';
export const opzioniCookie: CookieOptions = {
  httpOnly: true, secure: config.nodeEnv === 'production', sameSite: 'lax', path: '/'
};

export function leggiToken(request: Request): string | null {
  const cookies = request.headers.cookie?.split(';') ?? [];
  const prefisso = nomeCookie + '=';
  let token: string | null = null;

  for (const parte of cookies) {
    const cookie = parte.trim();
    if (!cookie.startsWith(prefisso)) continue;
    if (token !== null) return null; // Cookie duplicato.
    token = cookie.slice(prefisso.length);
  }
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return token;
}

export function richiediUtente(accountService: AccountService): RequestHandler {
  return async (request, response, next) => {
    try {
      response.locals.user = await accountService.utenteCorrente(leggiToken(request));
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function leggiUtente(accountService: AccountService): RequestHandler {
  return async (request, response, next) => {
    const token = leggiToken(request);
    if (!token) return next();

    try {
      response.locals.user = await accountService.utenteCorrente(token);
      next();
    } catch (error) {
      // La pagina pubblica resta accessibile a sessione scaduta.
      if (error instanceof ErroreAccount && error.status === 401) return next();
      next(error);
    }
  };
}

export const richiediAmministratore: RequestHandler = (_request, response, next) => {
  if ((response.locals.user as Utente).role !== 'ADMIN') {
    next(new ErroreAccount(403, 'FORBIDDEN', 'Operazione riservata agli amministratori.'));
  } else next();
};
