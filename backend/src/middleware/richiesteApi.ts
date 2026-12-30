import { RequestHandler } from 'express';
import { config } from '../config/environment';
import { ErroreAccount } from '../services/AccountService';

export function leggiIntero(valore: unknown): number {
  if (typeof valore !== 'string' || !/^\d+$/.test(valore)) return Number.NaN;
  return Number(valore);
}

export const controllaRichiesta: RequestHandler = (request, response, next) => {
  response.set('Cache-Control', 'no-store');
  if (!['POST', 'PATCH', 'DELETE', 'PUT'].includes(request.method)) return next();

  const origin = request.get('Origin');
  const origineServer = `${request.protocol}://${request.get('host')}`;
  const origineConsentita = origin === undefined || origin === config.corsOrigin || origin === origineServer;
  const esternaSenzaOrigine = request.get('Sec-Fetch-Site') === 'cross-site' && origin === undefined;
  // Blocca i form inviati da altri siti.
  if (request.get('X-Requested-With') !== 'XMLHttpRequest'
    || !origineConsentita || esternaSenzaOrigine) {
    next(new ErroreAccount(403, 'INVALID_ORIGIN', 'Origine della richiesta non consentita.'));
    return;
  }
  const corpoFacoltativo = request.path === '/auth/logout'
    || /^\/quests\/\d+\/(accept|publish|archive)\/?$/.test(request.path);
  const lunghezza = request.get('Content-Length') ?? '0';
  const conCorpo = lunghezza !== '0'
    || request.get('Transfer-Encoding') !== undefined;
  if ((!corpoFacoltativo || conCorpo) && !request.is('application/json')) {
    next(new ErroreAccount(415, 'JSON_REQUIRED', 'La richiesta deve usare application/json.'));
    return;
  }
  next();
};
