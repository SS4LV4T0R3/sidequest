import path from 'node:path';

export const SERVER_TIMEZONE = 'Europe/Rome';

export interface ImpostazioniServer {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number | string;
  timezone: typeof SERVER_TIMEZONE;
  corsOrigin: string;
  databaseStorage: string;
}

export function leggiImpostazioni(env: NodeJS.ProcessEnv, backendDirectory: string): ImpostazioniServer {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    throw new Error('NODE_ENV deve essere development, test o production.');
  }
  if (env.TZ && env.TZ !== SERVER_TIMEZONE) {
    throw new Error('TZ deve essere Europe/Rome.');
  }
  if (env.DATABASE_URL) {
    throw new Error('Per SQLite usa DB_STORAGE al posto di DATABASE_URL.');
  }
  const rawPort = env.PORT ?? '3000';
  // IIS può passare una named pipe al posto della porta.
  const namedPipe = process.platform === 'win32' && nodeEnv === 'production'
    && /^\\\\\.\\pipe\\[^\\]+$/.test(rawPort);
  const numericPort = Number(rawPort);
  if (!namedPipe && (!/^\d+$/.test(rawPort) || !Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535)) {
    throw new Error('PORT deve essere un numero intero tra 1 e 65535.');
  }
  const port = namedPipe ? rawPort : numericPort;
  const host = env.HOST ?? '127.0.0.1';
  if (!host.trim() || host !== host.trim()) {
    throw new Error('HOST deve essere valorizzato e senza spazi alle estremità.');
  }

  const corsOrigin = env.CORS_ORIGIN ?? 'http://localhost:4200';
  let originUrl: URL;
  try {
    originUrl = new URL(corsOrigin);
  } catch {
    throw new Error('CORS_ORIGIN deve indicare una sola origine HTTP o HTTPS.');
  }
  if (!['http:', 'https:'].includes(originUrl.protocol) || originUrl.origin !== corsOrigin) {
    throw new Error('CORS_ORIGIN deve indicare una sola origine HTTP o HTTPS senza percorso.');
  }

  const storage = env.DB_STORAGE ?? './database.sqlite';
  if (!storage.trim()) {
    throw new Error('DB_STORAGE non può essere vuoto.');
  }
  return {
    nodeEnv,
    host,
    port,
    timezone: SERVER_TIMEZONE,
    corsOrigin,
    databaseStorage: storage === ':memory:' ? storage : path.resolve(backendDirectory, storage)
  };
}
