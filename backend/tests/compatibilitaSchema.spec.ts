import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Sequelize } from 'sequelize';

function eseguiScript(script: string, dbPath: string) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: '',
      TZ: 'Europe/Rome',
      CORS_ORIGIN: 'http://localhost:4200',
      DB_STORAGE: dbPath
    },
    encoding: 'utf8',
    windowsHide: true
  });
}

describe('Compatibilità dello schema SQLite', () => {
  let directory: string;

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'sidequest-schema-test-'));
  });

  afterAll(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('aggiorna un database con lo schema R01 precedente preservando utenti, sessioni e missioni', async () => {
    const databasePrecedente = path.join(directory, 'legacy-r01.sqlite');
    const raw = new Sequelize({ dialect: 'sqlite', storage: databasePrecedente, logging: false });
    const scadenzaFutura = new Date(Date.now() + 3_600_000).toISOString();

    try {
      // Schema R01 prima di participationConditions.
      await raw.query(`CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email VARCHAR(255) NOT NULL UNIQUE,
        passwordHash VARCHAR(255) NOT NULL,
        nickname VARCHAR(50) NOT NULL UNIQUE,
        bio TEXT,
        role TEXT DEFAULT 'USER',
        isActive TINYINT(1) NOT NULL DEFAULT 1,
        score INTEGER DEFAULT 0,
        createdAt DATETIME NOT NULL,
        updatedAt DATETIME NOT NULL
      )`);
      await raw.query(`CREATE TABLE sessions (
        id VARCHAR(64) PRIMARY KEY,
        userId INTEGER NOT NULL,
        expiresAt DATETIME NOT NULL,
        createdAt DATETIME NOT NULL,
        updatedAt DATETIME NOT NULL
      )`);
      await raw.query(`CREATE TABLE quests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        authorId INTEGER NOT NULL,
        title VARCHAR(120) NOT NULL,
        summary TEXT NOT NULL,
        category VARCHAR(50) NOT NULL,
        mode TEXT NOT NULL,
        durationMinutes INTEGER,
        latitude FLOAT DEFAULT NULL,
        longitude FLOAT DEFAULT NULL,
        locationName VARCHAR(255),
        points INTEGER DEFAULT 100,
        status TEXT DEFAULT 'DRAFT',
        createdAt DATETIME NOT NULL,
        updatedAt DATETIME NOT NULL
      )`);
      await raw.query(`INSERT INTO users (id, email, passwordHash, nickname, role, isActive, score, createdAt, updatedAt)
        VALUES (1, 'legacy@example.test', 'hash-salvato', 'UtenteLegacy', 'USER', 1, 25, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
      await raw.query(`INSERT INTO sessions (id, userId, expiresAt, createdAt, updatedAt)
        VALUES ('${'b'.repeat(64)}', 1, '${scadenzaFutura}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
      await raw.query(`INSERT INTO quests (id, authorId, title, summary, category, mode, status, points, createdAt, updatedAt)
        VALUES (1, 1, 'CITTÀ Storica', 'Creata prima dell’aggiornamento.', 'ATTIVITÀ', 'ORDINARY', 'PUBLISHED', 100, CURRENT_TIMESTAMP, '2026-01-02 03:04:05.000 +00:00')`);
    } finally {
      await raw.close();
    }

    const verificaSchema = `
      const { preparaSchema } = require('./dist/config/schema');
      const { sequelize } = require('./dist/config/database');
      const { Utente, Sessione } = require('./dist/models');
      const { MissioniService } = require('./dist/services/MissioniService');
      (async () => {
        await preparaSchema();
        // Una seconda esecuzione deve essere idempotente.
        await preparaSchema();
        const user = await Utente.findByPk(1);
        const session = await Sessione.findByPk('${'b'.repeat(64)}');
        const service = new MissioniService();
        const listed = await service.elencaMissioniPubbliche({ q: 'città', category: 'attività' });
        const created = await service.creaMissione(user, {
          title: 'Nuova dopo migrazione',
          summary: 'Verifica colonna aggiunta.',
          category: 'Esplorazione',
          mode: 'ORDINARIA',
          participationConditions: 'Scarpe comode'
        });
        console.log(JSON.stringify({
          email: user.email, userId: session.userId, total: listed.total,
          missione: listed.quests[0], condizioni: created.participationConditions
        }));
      })().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => sequelize.close());
    `;

    const risultato = eseguiScript(verificaSchema, databasePrecedente);
    expect(risultato.status).withContext(risultato.stderr).toBe(0);
    const dati = JSON.parse(risultato.stdout);
    expect(dati.email).toBe('legacy@example.test');
    expect(dati.userId).toBe(1);
    expect(dati.total).toBe(1);
    expect(dati.missione.title).toBe('CITTÀ Storica');
    expect(dati.missione.mode).toBe('ORDINARIA');
    expect(dati.missione.status).toBe('PUBBLICATA');
    expect(dati.missione.updatedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(dati.missione.participationConditions).toBeNull();
    expect(dati.condizioni).toBe('Scarpe comode');
  }, 15000);

  it('segnala uno schema incompatibile senza cancellare dati esistenti', async () => {
    const databaseIncompatibile = path.join(directory, 'broken-93ebbe94.sqlite');
    const raw = new Sequelize({ dialect: 'sqlite', storage: databaseIncompatibile, logging: false });
    try {
      await raw.query(`CREATE TABLE quests (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        presentation TEXT NOT NULL,
        creatorId TEXT NOT NULL
      )`);
      await raw.query(`INSERT INTO quests (id, title, presentation, creatorId)
        VALUES ('uuid-1', 'Vecchia bozza', 'Testo', '1')`);
    } finally {
      await raw.close();
    }

    const controllaSchema = `
      const { preparaSchema } = require('./dist/config/schema');
      const { sequelize } = require('./dist/config/database');
      preparaSchema()
        .then(() => { process.exitCode = 1; })
        .catch((error) => { console.log(error.message); })
        .finally(() => sequelize.close());
    `;
    const risultato = eseguiScript(controllaSchema, databaseIncompatibile);
    expect(risultato.status).withContext(risultato.stderr).toBe(0);
    expect(risultato.stdout).toMatch(/Schema della tabella quests non compatibile/);

    const dopoVerifica = new Sequelize({ dialect: 'sqlite', storage: databaseIncompatibile, logging: false });
    try {
      const [rows] = await dopoVerifica.query('SELECT id FROM quests');
      expect(rows.length).toBe(1);
    } finally {
      await dopoVerifica.close();
    }
  });
});
