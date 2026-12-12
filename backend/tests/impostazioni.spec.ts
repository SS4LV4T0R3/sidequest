import path from 'node:path';
import { leggiImpostazioni } from '../src/config/impostazioni';

describe('leggiImpostazioni', () => {
  const backendDirectory = path.resolve('backend');

  it('usa SQLite locale e una sola origine frontend', () => {
    expect(leggiImpostazioni({}, backendDirectory)).toEqual({
      nodeEnv: 'development', host: '127.0.0.1', port: 3000,
      timezone: 'Europe/Rome', corsOrigin: 'http://localhost:4200',
      databaseStorage: path.join(backendDirectory, 'database.sqlite')
    });
  });

  it('risolve il percorso del database dalla cartella backend', () => {
    expect(leggiImpostazioni({ DB_STORAGE: './local.sqlite' }, backendDirectory).databaseStorage).toBe(path.resolve(backendDirectory, 'local.sqlite'));
  });

  it('consente un database in memoria', () => {
    expect(leggiImpostazioni({ DB_STORAGE: ':memory:' }, backendDirectory).databaseStorage).toBe(':memory:');
  });

  it('accetta la named pipe di IIS solo in produzione Windows', () => {
    if (process.platform !== 'win32') pending('IIS è disponibile su Windows.');
    const pipe = String.raw`\\.\pipe\sidequest`;
    expect(leggiImpostazioni({ NODE_ENV: 'production', PORT: pipe }, backendDirectory).port).toBe(pipe);
    expect(() => leggiImpostazioni({ NODE_ENV: 'development', PORT: pipe }, backendDirectory)).toThrowError(/PORT/);
    expect(() => leggiImpostazioni({ NODE_ENV: 'production', PORT: pipe.replace('sidequest', '') }, backendDirectory)).toThrowError(/PORT/);
  });

  for (const port of ['0', '-1', '65536', '3000.5', '', ' ', '3000x']) {
    it(`rifiuta una porta non valida: ${JSON.stringify(port)}`, () => {
      expect(() => leggiImpostazioni({ PORT: port }, backendDirectory)).toThrowError(/PORT/);
    });
  }

  for (const port of ['1', '65535']) {
    it(`accetta la porta limite ${port}`, () => {
      expect(leggiImpostazioni({ PORT: port }, backendDirectory).port).toBe(Number(port));
    });
  }

  for (const origin of ['*', 'ftp://localhost', 'http://localhost:4200/', 'http://localhost:4200/path',
    'http://user:password@localhost:4200', 'http://localhost:4200?x=1']) {
    it(`rifiuta un'origine CORS non valida: ${origin}`, () => {
      expect(() => leggiImpostazioni({ CORS_ORIGIN: origin }, backendDirectory)).toThrowError(/CORS_ORIGIN/);
    });
  }

  it('accetta una singola origine HTTPS', () => {
    expect(leggiImpostazioni({ CORS_ORIGIN: 'https://sidequest.example' }, backendDirectory).corsOrigin).toBe('https://sidequest.example');
  });

  it('non dichiara un supporto PostgreSQL assente', () => {
    expect(() => leggiImpostazioni({ DATABASE_URL: 'postgres://localhost/sidequest' }, backendDirectory)).toThrowError(/SQLite/);
  });

  it('richiede il fuso Europe/Rome', () => {
    expect(() => leggiImpostazioni({ TZ: 'UTC' }, backendDirectory)).toThrowError(/Europe\/Rome/);
  });

  it('rifiuta un percorso database vuoto', () => {
    expect(() => leggiImpostazioni({ DB_STORAGE: ' ' }, backendDirectory)).toThrowError(/DB_STORAGE/);
  });

  it('rifiuta un ambiente sconosciuto', () => {
    expect(() => leggiImpostazioni({ NODE_ENV: 'staging' }, backendDirectory)).toThrowError(/NODE_ENV/);
  });

  for (const host of ['', ' ']) {
    it(`rifiuta un host vuoto: ${JSON.stringify(host)}`, () => {
      expect(() => leggiImpostazioni({ HOST: host }, backendDirectory)).toThrowError(/HOST/);
    });
  }
});
