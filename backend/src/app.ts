import express, { Express } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { config } from './config/environment';
import { errorHandler } from './middleware/errorHandler';
import { accountRouter } from './routes/accounts';
import { healthRouter } from './routes/health';
import { questRouter } from './routes/quests';

export function createApp(frontendDirectory = path.resolve(__dirname, '../public')): Express {
  const application = express();

  application.disable('x-powered-by');
  // App Service inoltra le richieste attraverso il proprio proxy.
  if (config.nodeEnv === 'production') application.set('trust proxy', 1);
  application.use(express.json({ limit: '32kb' }));

  application.use('/api', healthRouter);
  application.use('/api', accountRouter);
  application.use('/api/quests', questRouter);

  if (existsSync(path.join(frontendDirectory, 'index.html'))) {
    application.use(express.static(frontendDirectory, {
      setHeaders(response, filePath) {
        // Angular cambia il nome dei bundle a ogni modifica: si possono conservare in cache.
        const fingerprinted = /-[A-Z0-9]{8}\.(js|css)$/i.test(path.basename(filePath));
        response.setHeader('Cache-Control', fingerprinted ? 'public, max-age=31536000, immutable' : 'no-cache');
      }
    }));
    application.get(/^(?!\/api(?:\/|$)).*/, (_request, response) => {
      response.setHeader('Cache-Control', 'no-cache');
      response.sendFile(path.join(frontendDirectory, 'index.html'));
    });
  }

  application.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  application.use(errorHandler);
  return application;
}

export const app = createApp();
