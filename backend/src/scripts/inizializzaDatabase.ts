import { sequelize } from '../config/database';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/environment';
import { preparaSchema } from '../config/schema';

async function inizializzaDatabase(): Promise<void> {
  try {
    if (config.databaseStorage !== ':memory:') {
      await mkdir(path.dirname(config.databaseStorage), { recursive: true });
    }
    await sequelize.authenticate();
    await preparaSchema();
    console.log(`Schema SQLite inizializzato in ${config.databaseStorage}`);
  } finally {
    await sequelize.close();
  }
}

inizializzaDatabase().catch((error: unknown) => {
  console.error('Inizializzazione del database non riuscita:', error);
  process.exitCode = 1;
});
