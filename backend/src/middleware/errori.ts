import { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { UniqueConstraintError, ValidationError } from 'sequelize';
import { ErroreAccount } from '../services/AccountService';
import { ErroreCapacitaPassword } from '../services/PasswordService';
import { ErroreMissione } from '../services/MissioniService';

export function gestisciRichiesta(action: (request: Request, response: Response) => void | Promise<void>): RequestHandler {
  return async (request, response, next) => {
    try {
      await action(request, response);
    } catch (error) {
      next(error);
    }
  };
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ErroreCapacitaPassword) {
    response.set('Retry-After', '1');
    response.status(503).json({ error: { code: 'SERVER_BUSY', message: 'Server occupato. Riprovare tra poco.' } });
    return;
  }
  if (error instanceof ErroreAccount || error instanceof ErroreMissione) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof UniqueConstraintError) {
    response.status(409).json({ error: { code: 'ACCOUNT_CONFLICT', message: 'Email o nickname già utilizzati.' } });
    return;
  }
  if (error instanceof ValidationError) {
    response.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Dati non validi.' } });
    return;
  }
  if (error instanceof SyntaxError && 'body' in error) {
    response.status(400).json({ error: { code: 'INVALID_JSON', message: 'JSON non valido.' } });
    return;
  }
  if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large') {
    response.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'La richiesta supera la dimensione consentita.' } });
    return;
  }
  if (typeof error === 'object' && error !== null && 'status' in error) {
    if (error.status === 400) {
      response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Richiesta non valida.' } });
      return;
    }
    if (error.status === 415) {
      response.status(415).json({ error: { code: 'UNSUPPORTED_FORMAT', message: 'Codifica della richiesta non supportata.' } });
      return;
    }
  }
  console.error('Errore inatteso nella richiesta:', error);
  response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Errore interno del server.' } });
};
