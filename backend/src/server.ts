import { Server } from 'node:http';
import { app } from './app';
import { config } from './config/environment';
import { sequelize } from './config/database';
import { preparaSchema } from './config/schema';

async function avviaServer(): Promise<void> {
  await sequelize.authenticate();
  await preparaSchema();

  const server = await new Promise<Server>((resolve, reject) => {
    const onListening = () => resolve(listener);
    const listener = typeof config.port === 'string'
      ? app.listen(config.port, onListening)
      : app.listen(config.port, config.host, onListening);
    listener.once('error', reject);
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.setTimeout(30_000);
  console.log(`API SideQuest in ascolto su http://${config.host}:${config.port}`);

  let shuttingDown = false;
  const shutdown = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    const deadline = setTimeout(() => {
      console.error('Tempo di arresto scaduto');
      process.exit(1);
    }, 10_000);
    deadline.unref();

    server.close(async (error) => {
      try {
        await sequelize.close();
        if (error) throw error;
      } catch (closeError) {
        console.error('Errore durante l’arresto del server:', closeError);
        process.exitCode = 1;
      } finally {
        clearTimeout(deadline);
      }
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

avviaServer().catch(async (error: unknown) => {
  console.error('Avvio delle API SideQuest non riuscito:', error);
  await sequelize.close().catch(() => undefined);
  process.exitCode = 1;
});
