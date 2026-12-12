import { RequestHandler } from 'express';
import { config } from '../config/environment';

export const intestazioniSicurezza: RequestHandler = (_request, response, next) => {
  response.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Angular inserisce gli stili dei componenti direttamente nella pagina.
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'"
  });
  if (config.nodeEnv === 'production') {
    response.set('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
};
