import express, { Express } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { config } from './config/environment';
import { errorHandler, gestisciRichiesta } from './middleware/errori';
import { accountRouter } from './routes/accountRouter';
import { healthRouter } from './routes/healthRouter';
import { missioniRouter } from './routes/missioniRouter';
import { limiteApi } from './middleware/rateLimit';
import { controllaRichiesta } from './middleware/richiesteApi';
import { intestazioniSicurezza } from './middleware/sicurezza';

function sostituisciBlocco(html: string, nome: string, sostituzione = ''): string {
  const apertura = `<!-- ${nome} -->`;
  const chiusura = `<!-- /${nome} -->`;
  const inizio = html.indexOf(apertura);
  const fine = html.indexOf(chiusura, inizio + apertura.length);
  if (inizio === -1 || fine === -1) return html;
  return html.slice(0, inizio) + sostituzione + html.slice(fine + chiusura.length);
}

export function creaApplicazione(frontendDirectory = path.resolve(__dirname, '../public')): Express {
  const application = express();

  application.disable('x-powered-by');
  // Proxy di Azure App Service.
  if (config.nodeEnv === 'production') application.set('trust proxy', 1);
  application.use(intestazioniSicurezza);
  application.use('/api', limiteApi, controllaRichiesta);
  // Venti obiettivi in UTF-8 possono superare 32 KB.
  application.use('/api/quests', express.json({ limit: '128kb' }), missioniRouter);
  application.use('/api', express.json({ limit: '32kb' }), healthRouter, accountRouter);

  const indice = path.join(frontendDirectory, 'index.html');
  if (existsSync(indice)) {
    application.use(express.static(frontendDirectory, {
      setHeaders(response, filePath) {
        // Solo i bundle con hash possono restare in cache.
        const fingerprinted = /-[A-Z0-9]{8}\.(js|css)$/i.test(path.basename(filePath));
        response.setHeader('Cache-Control', fingerprinted ? 'public, max-age=31536000, immutable' : 'no-cache');
      }
    }));
    application.get('/missioni', (_request, response) => {
      response.setHeader('Cache-Control', 'no-cache');
      response.sendFile(indice);
    });
    application.get(/^(?!\/api(?:\/|$)).*/i, gestisciRichiesta(async (request, response) => {
      if (path.extname(request.path)) {
        response.status(404).end();
        return;
      }
      // Esclude il catalogo dalle altre pagine.
      const html = await readFile(indice, 'utf8');
      const pagina = sostituisciBlocco(html, 'metadati-missioni', '<title>SideQuest</title>');
      response.setHeader('Cache-Control', 'no-cache');
      response.type('html').send(sostituisciBlocco(pagina, 'presentazione-missioni'));
    }));
  }

  application.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route inesistente.' } });
  });

  application.use(errorHandler);
  return application;
}

export const app = creaApplicazione();
