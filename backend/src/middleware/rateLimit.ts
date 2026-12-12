import { RequestHandler } from 'express';
import { ErroreAccount } from '../services/AccountService';

export function creaLimiteRichieste(limite: number, intervalloMs: number): RequestHandler {
  // Contatori locali alla singola istanza Azure.
  const tentativi = new Map<string, { count: number; expiresAt: number }>();

  return (request, response, next) => {
    const adesso = Date.now();
    for (const [key, tentativo] of tentativi) {
      if (tentativo.expiresAt <= adesso) {
        tentativi.delete(key);
      }
    }
    const key = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    const tentativo = tentativi.get(key) ?? { count: 0, expiresAt: adesso + intervalloMs };
    if (tentativo.count >= limite || (!tentativi.has(key) && tentativi.size >= 1000)) {
      response.set('Retry-After', String(Math.ceil((tentativo.expiresAt - adesso) / 1000)));
      next(new ErroreAccount(429, 'TOO_MANY_ATTEMPTS', 'Troppi tentativi. Riprovare più tardi.'));
      return;
    }
    tentativo.count += 1;
    tentativi.set(key, tentativo);
    next();
  };
}

export const limiteAccessi = creaLimiteRichieste(40, 15 * 60 * 1000);
export const limiteApi = creaLimiteRichieste(300, 60 * 1000);
