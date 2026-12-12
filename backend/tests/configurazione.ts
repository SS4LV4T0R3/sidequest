import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Il backend legge il percorso di SQLite al primo caricamento.
export const directory = mkdtempSync(path.join(tmpdir(), 'sidequest-test-'));
export const database = path.join(directory, 'test.sqlite');
process.env.NODE_ENV = 'test';
process.env.DB_STORAGE = database;
process.env.TZ = 'Europe/Rome';
process.env.CORS_ORIGIN = 'http://localhost:4200';
process.env.DATABASE_URL = '';
process.env.ADMIN_EMAIL = '';
process.env.ADMIN_NICKNAME = '';
process.env.ADMIN_PASSWORD = '';
