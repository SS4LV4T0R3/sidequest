const assert = require('node:assert/strict');
const { after, before, it } = require('node:test');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Sequelize } = require('sequelize');

let directory;

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'sidequest-schema-test-'));
});

after(async () => {
  if (directory) {
    assert(path.isAbsolute(directory) && directory.startsWith(path.join(tmpdir(), 'sidequest-schema-test-')));
    await rm(directory, { recursive: true, force: true });
  }
});

function runBackendSnippet(script, dbPath) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      TZ: 'Europe/Rome',
      CORS_ORIGIN: 'http://localhost:4200',
      DB_STORAGE: dbPath
    },
    encoding: 'utf8',
    windowsHide: true
  });
}

it('aggiorna un database con lo schema R01 precedente preservando utenti, sessioni e missioni', async () => {
  const legacyDb = path.join(directory, 'legacy-r01.sqlite');
  const raw = new Sequelize({ dialect: 'sqlite', storage: legacyDb, logging: false });
  const futureExpiry = new Date(Date.now() + 3600_000).toISOString();

  try {
    // Ricrea esattamente lo schema del commit 95509fb (senza participationConditions).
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
      VALUES ('${'b'.repeat(64)}', 1, '${futureExpiry}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
    await raw.query(`INSERT INTO quests (id, authorId, title, summary, category, mode, status, points, createdAt, updatedAt)
      VALUES (1, 1, 'Missione Storica', 'Creata prima dell’aggiornamento.', 'Cultura', 'ORDINARY', 'PUBLISHED', 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
  } finally {
    await raw.close();
  }

  const verifyScript = `
    const assert = require('node:assert/strict');
    const { ensureDatabaseSchema } = require('./dist/config/schema');
    const { sequelize } = require('./dist/config/database');
    const { User, Session } = require('./dist/models');
    const { QuestService } = require('./dist/services/QuestService');
    (async () => {
      await ensureDatabaseSchema();
      // Una seconda esecuzione deve essere idempotente.
      await ensureDatabaseSchema();
      const user = await User.findByPk(1);
      assert.equal(user.email, 'legacy@example.test');
      const session = await Session.findByPk('${'b'.repeat(64)}');
      assert.equal(session.userId, 1);
      const service = new QuestService();
      const listed = await service.listPublicQuests();
      assert.equal(listed.total, 1);
      assert.equal(listed.quests[0].title, 'Missione Storica');
      assert.equal(listed.quests[0].participationConditions, null);
      const created = await service.createQuest(user, {
        title: 'Nuova dopo migrazione',
        summary: 'Verifica colonna aggiunta.',
        category: 'Esplorazione',
        mode: 'ORDINARY',
        participationConditions: 'Scarpe comode'
      });
      assert.equal(created.participationConditions, 'Scarpe comode');
    })().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => sequelize.close());
  `;

  const result = runBackendSnippet(verifyScript, legacyDb);
  assert.equal(result.status, 0, result.stderr);
});

it('segnala uno schema incompatibile senza cancellare dati esistenti', async () => {
  const brokenDb = path.join(directory, 'broken-93ebbe94.sqlite');
  const raw = new Sequelize({ dialect: 'sqlite', storage: brokenDb, logging: false });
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

  const checkScript = `
    const { ensureDatabaseSchema } = require('./dist/config/schema');
    const { sequelize } = require('./dist/config/database');
    ensureDatabaseSchema()
      .then(() => { process.exitCode = 1; })
      .catch((error) => { console.log(error.message); })
      .finally(() => sequelize.close());
  `;
  const result = runBackendSnippet(checkScript, brokenDb);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Schema della tabella quests non compatibile/);

  // Verifica che i dati non siano stati eliminati.
  const afterCheck = new Sequelize({ dialect: 'sqlite', storage: brokenDb, logging: false });
  try {
    const [rows] = await afterCheck.query('SELECT id FROM quests');
    assert.equal(rows.length, 1);
  } finally {
    await afterCheck.close();
  }
});
