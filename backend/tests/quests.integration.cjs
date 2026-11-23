const assert = require('node:assert/strict');
const { before, after, it } = require('node:test');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

let directory, app, createApp, server, base, sequelize;
let User, Session, Quest, Objective, Participation, ensureDatabaseSchema;
let author, otherUser, authorCookie, otherCookie;
const password = 'Una passphrase sicura 2026';

async function request(method, route, body, cookie, extraHeaders = {}) {
  const headers = { 'X-Requested-With': 'XMLHttpRequest', ...extraHeaders };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return { response, body: text ? JSON.parse(text) : null };
}

function cookieFrom(response) {
  return response.headers.get('set-cookie').split(';')[0];
}

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'sidequest-quests-test-'));
  process.env.NODE_ENV = 'test';
  process.env.DB_STORAGE = path.join(directory, 'quests.sqlite');
  process.env.TZ = 'Europe/Rome';
  process.env.CORS_ORIGIN = 'http://localhost:4200';
  delete process.env.DATABASE_URL;

  ({ app, createApp } = require('../dist/app'));
  ({ sequelize } = require('../dist/config/database'));
  ({ ensureDatabaseSchema } = require('../dist/config/schema'));
  ({ User, Session, Quest, Objective, Participation } = require('../dist/models'));

  await ensureDatabaseSchema();
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;

  author = (await request('POST', '/api/auth/register', {
    email: 'autore@example.test', nickname: 'AutoreUno', password
  })).body.user;
  otherUser = (await request('POST', '/api/auth/register', {
    email: 'altro@example.test', nickname: 'AltroUtente', password
  })).body.user;

  authorCookie = cookieFrom((await request('POST', '/api/auth/login', {
    email: author.email, password
  })).response);
  otherCookie = cookieFrom((await request('POST', '/api/auth/login', {
    email: otherUser.email, password
  })).response);
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  if (sequelize) await sequelize.close();
  if (directory) {
    assert(path.isAbsolute(directory) && directory.startsWith(path.join(tmpdir(), 'sidequest-quests-test-')));
    await rm(directory, { recursive: true, force: true });
  }
});

it('rifiuta creazione e gestione missioni senza sessione valida, con token falso, scaduto o disattivato', async () => {
  const validPayload = {
    title: 'Passeggiata al porto',
    summary: 'Scopri i moli storici.',
    category: 'Esplorazione',
    mode: 'ORDINARY'
  };

  assert.equal((await request('POST', '/api/quests', validPayload)).response.status, 401);
  assert.equal((await request('POST', '/api/quests', validPayload, 'sidequest_session=falso')).response.status, 401);
  assert.equal((await request('POST', '/api/quests', validPayload, `sidequest_session=${'a'.repeat(64)}`)).response.status, 401);
  assert.equal((await request('GET', '/api/quests/mine')).response.status, 401);

  // Verifica rifiuto con sessione scaduta e con account disattivato.
  const tempUser = (await request('POST', '/api/auth/register', {
    email: 'scaduto@example.test', nickname: 'UtenteScaduto', password
  })).body.user;
  const expiredCookie = cookieFrom((await request('POST', '/api/auth/login', {
    email: tempUser.email, password
  })).response);
  await Session.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { userId: tempUser.id } });
  assert.equal((await request('POST', '/api/quests', validPayload, expiredCookie)).response.status, 401);

  const disabledCookie = cookieFrom((await request('POST', '/api/auth/login', {
    email: tempUser.email, password
  })).response);
  await User.update({ isActive: false }, { where: { id: tempUser.id } });
  assert.equal((await request('POST', '/api/quests', validPayload, disabledCookie)).response.status, 401);
});

it('verifica origine e header X-Requested-With sulle scritture delle missioni', async () => {
  const payload = {
    title: 'Sfida CSRF',
    summary: 'Non deve passare senza header.',
    category: 'Cultura',
    mode: 'ORDINARY'
  };
  assert.equal((await request('POST', '/api/quests', payload, authorCookie, { 'X-Requested-With': '' })).response.status, 403);
  assert.equal((await request('POST', '/api/quests', payload, authorCookie, { Origin: 'https://evil.example' })).response.status, 403);
});

it('crea una bozza con autore ricavato dalla sessione, associazioni Sequelize funzionanti e coordinate zero preservate', async () => {
  // Campi non consentiti o spoofing autore/stato devono essere respinti.
  for (const forbidden of [
    { authorId: otherUser.id },
    { creatorId: otherUser.id },
    { status: 'PUBLISHED' },
    { role: 'ADMIN' }
  ]) {
    const rejected = await request('POST', '/api/quests', {
      title: 'Tentativo spoofing',
      summary: 'Presentazione.',
      category: 'Cultura',
      mode: 'ORDINARY',
      ...forbidden
    }, authorCookie);
    assert.equal(rejected.response.status, 400);
  }

  const created = await request('POST', '/api/quests', {
    title: '  Null Island  ',
    summary: '  Missione esattamente sulle coordinate 0, 0.  ',
    category: '  Esplorazione  ',
    mode: 'ORDINARY',
    latitude: 0,
    longitude: 0,
    locationName: '  Equatore e meridiano zero  ',
    participationConditions: '  Nessun requisito speciale  ',
    points: 150,
    objectives: [
      { title: '  Prima tappa  ', description: '  Osserva la mappa.  ' },
      { title: 'Seconda tappa', description: 'Annota il punto.' }
    ]
  }, authorCookie);

  assert.equal(created.response.status, 201);
  const quest = created.body.quest;
  assert.equal(typeof quest.id, 'number');
  assert.equal(quest.authorId, author.id);
  assert.equal(quest.author.nickname, author.nickname);
  assert.equal(quest.author.email, undefined);
  assert.equal(quest.status, 'DRAFT');
  assert.equal(quest.availability, null);
  assert.equal(quest.title, 'Null Island');
  assert.equal(quest.latitude, 0);
  assert.equal(quest.longitude, 0);
  assert.equal(quest.objectives.length, 2);
  assert.equal(quest.objectives[0].orderIndex, 1);
  assert.equal(quest.objectives[1].orderIndex, 2);

  // Controlla le associazioni reali Sequelize autore <-> missione <-> obiettivi.
  const questRecord = await Quest.findByPk(quest.id);
  const loadedAuthor = await questRecord.getAuthor();
  assert.equal(loadedAuthor.id, author.id);
  const userRecord = await User.findByPk(author.id);
  const createdQuests = await userRecord.getCreatedQuests();
  assert(createdQuests.some((item) => item.id === quest.id));
  const objectives = await questRecord.getObjectives();
  assert.equal(objectives.length, 2);
});

it('valida rigorosamente input, coordinate fuori intervallo, coppia incompleta e durata errata', async () => {
  const basePayload = {
    title: 'Missione valida',
    summary: 'Presentazione valida',
    category: 'Fotografia',
    mode: 'ORDINARY'
  };

  const invalidCases = [
    { ...basePayload, title: '   ' },
    { ...basePayload, summary: '   ' },
    { ...basePayload, category: '   ' },
    { ...basePayload, title: 'a'.repeat(121) },
    { ...basePayload, mode: 'INESISTENTE' },
    { ...basePayload, durationMinutes: 20 },
    { ...basePayload, mode: 'SECRET_TIMED' },
    { ...basePayload, mode: 'SECRET_TIMED', durationMinutes: 0 },
    { ...basePayload, mode: 'SECRET_TIMED', durationMinutes: -10 },
    { ...basePayload, mode: 'SECRET_TIMED', durationMinutes: 12.5 },
    { ...basePayload, mode: 'SECRET_TIMED', durationMinutes: 1441 },
    { ...basePayload, latitude: 100, longitude: 14 },
    { ...basePayload, latitude: 40, longitude: 999 },
    { ...basePayload, latitude: 40.8, longitude: null },
    { ...basePayload, latitude: null, longitude: 14.2 },
    { ...basePayload, latitude: '40.8', longitude: '14.2' },
    { ...basePayload, points: 5 },
    { ...basePayload, objectives: [{ title: '   ', description: 'Desc' }] }
  ];

  const countBefore = await Quest.count();
  for (const invalidPayload of invalidCases) {
    const result = await request('POST', '/api/quests', invalidPayload, authorCookie);
    assert.equal(result.response.status, 400, `Expected 400 for ${JSON.stringify(invalidPayload)}`);
  }
  assert.equal(await Quest.count(), countBefore);
});

it('esclude le bozze dalle route pubbliche e impedisce lettura o modifica di bozze altrui', async () => {
  const draftResult = await request('POST', '/api/quests', {
    title: 'Bozza riservata',
    summary: 'Ancora in lavorazione.',
    category: 'Enigma',
    mode: 'ORDINARY'
  }, authorCookie);
  assert.equal(draftResult.response.status, 201);
  const draftId = draftResult.body.quest.id;

  // Non appare in nessuna lista pubblica (disponibili, non disponibili o tutte).
  for (const query of ['', '?availability=AVAILABLE', '?availability=UNAVAILABLE', '?availability=ALL']) {
    const publicList = await request('GET', `/api/quests${query}`);
    assert.equal(publicList.response.status, 200);
    assert.equal(publicList.body.quests.some((item) => item.id === draftId), false);
  }

  // Anonimi e altri utenti non possono leggerla né modificarla né pubblicarla.
  assert.equal((await request('GET', `/api/quests/${draftId}`)).response.status, 404);
  assert.equal((await request('GET', `/api/quests/${draftId}`, undefined, otherCookie)).response.status, 404);
  assert.equal((await request('PATCH', `/api/quests/${draftId}`, { title: 'Rubata' }, otherCookie)).response.status, 403);
  assert.equal((await request('POST', `/api/quests/${draftId}/publish`, {}, otherCookie)).response.status, 403);

  // L'autore la vede nel dettaglio e in /api/quests/mine.
  const authorDetail = await request('GET', `/api/quests/${draftId}`, undefined, authorCookie);
  assert.equal(authorDetail.response.status, 200);
  assert.equal(authorDetail.body.quest.id, draftId);

  const mine = await request('GET', '/api/quests/mine', undefined, authorCookie);
  assert.equal(mine.response.status, 200);
  assert(mine.body.quests.some((item) => item.id === draftId));

  const otherMine = await request('GET', '/api/quests/mine', undefined, otherCookie);
  assert.equal(otherMine.response.status, 200);
  assert.equal(otherMine.body.quests.some((item) => item.id === draftId), false);
});

it('rifiuta pubblicazione senza obiettivi, pubblica con dati completi e blocca modifiche con partecipanti', async () => {
  const created = await request('POST', '/api/quests', {
    title: 'Sfida culturale',
    summary: 'Visita una biblioteca storica.',
    category: 'Cultura',
    mode: 'ORDINARY',
    locationName: 'Napoli Centro'
  }, authorCookie);
  const questId = created.body.quest.id;

  // Senza obiettivi non si pubblica.
  const emptyPublish = await request('POST', `/api/quests/${questId}/publish`, {}, authorCookie);
  assert.equal(emptyPublish.response.status, 400);
  assert.equal(emptyPublish.body.error.code, 'INCOMPLETE_QUEST');

  // Aggiunta obiettivi e pubblicazione.
  const updated = await request('PATCH', `/api/quests/${questId}`, {
    objectives: [
      { title: 'Trova l’ingresso', description: 'Raggiungi il portone principale.' },
      { title: 'Annota la data', description: 'Leggi la targa commemorativa.' }
    ]
  }, authorCookie);
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.quest.objectives.length, 2);

  const published = await request('POST', `/api/quests/${questId}/publish`, {}, authorCookie);
  assert.equal(published.response.status, 200);
  assert.equal(published.body.quest.status, 'PUBLISHED');
  assert.equal(published.body.quest.availability, 'AVAILABLE');

  // Non si può ripubblicare una missione già pubblicata.
  assert.equal((await request('POST', `/api/quests/${questId}/publish`, {}, authorCookie)).response.status, 409);

  // Senza partecipanti l'autore può ancora modificarla, ma non svuotare gli obiettivi.
  assert.equal((await request('PATCH', `/api/quests/${questId}`, { objectives: [] }, authorCookie)).response.status, 400);
  const editedBeforeJoin = await request('PATCH', `/api/quests/${questId}`, {
    title: 'Sfida culturale aggiornata'
  }, authorCookie);
  assert.equal(editedBeforeJoin.response.status, 200);
  assert.equal(editedBeforeJoin.body.quest.title, 'Sfida culturale aggiornata');

  // Con un partecipante registrato la modifica viene bloccata.
  await Participation.create({
    userId: otherUser.id,
    questId,
    status: 'IN_PROGRESS',
    acceptedAt: new Date()
  });
  const blockedEdit = await request('PATCH', `/api/quests/${questId}`, {
    title: 'Modifica tardiva'
  }, authorCookie);
  assert.equal(blockedEdit.response.status, 409);
  assert.equal(blockedEdit.body.error.code, 'QUEST_HAS_PARTICIPANTS');

  const authorCheck = await request('GET', `/api/quests/${questId}`, undefined, authorCookie);
  assert.equal(authorCheck.body.quest.canEdit, false);
  assert.equal(authorCheck.body.quest.participantsCount, 1);
});

it('nasconde gli obiettivi delle missioni segrete nelle risposte pubbliche ma li mostra all’autore', async () => {
  const secretDraft = await request('POST', '/api/quests', {
    title: 'Enigma del chiostro',
    summary: 'Una sfida rapida di venti minuti nel centro antico.',
    category: 'Enigma',
    mode: 'SECRET_TIMED',
    durationMinutes: 20,
    locationName: 'Santa Chiara',
    participationConditions: 'Portare un taccuino.',
    objectives: [
      { title: 'SegretoUno', description: 'Testo segreto della prima tappa.' },
      { title: 'SegretoDue', description: 'Testo segreto della seconda tappa.' }
    ]
  }, authorCookie);
  assert.equal(secretDraft.response.status, 201);
  const secretId = secretDraft.body.quest.id;

  const published = await request('POST', `/api/quests/${secretId}/publish`, {}, authorCookie);
  assert.equal(published.response.status, 200);

  // Anonimo e altro utente NON devono ricevere gli obiettivi nel JSON.
  for (const sessionCookie of [undefined, otherCookie]) {
    const list = await request('GET', '/api/quests?q=chiostro', undefined, sessionCookie);
    assert.equal(list.response.status, 200);
    assert.equal(list.body.quests.length, 1);
    const listed = list.body.quests[0];
    assert.equal(listed.objectivesHidden, true);
    assert.equal(listed.objectivesCount, 2);
    assert.deepEqual(listed.objectives, []);
    assert.equal(listed.durationMinutes, 20);
    assert.equal(JSON.stringify(list.body).includes('SegretoUno'), false);

    const detail = await request('GET', `/api/quests/${secretId}`, undefined, sessionCookie);
    assert.equal(detail.response.status, 200);
    assert.equal(detail.body.quest.objectivesHidden, true);
    assert.deepEqual(detail.body.quest.objectives, []);
    assert.equal(JSON.stringify(detail.body).includes('Testo segreto'), false);
  }

  // L'autore vede i propri obiettivi segreti.
  const authorDetail = await request('GET', `/api/quests/${secretId}`, undefined, authorCookie);
  assert.equal(authorDetail.response.status, 200);
  assert.equal(authorDetail.body.quest.objectivesHidden, false);
  assert.equal(authorDetail.body.quest.objectives.length, 2);
  assert.equal(authorDetail.body.quest.objectives[0].title, 'SegretoUno');
});

it('supporta ricerca, filtri per categoria, modalità e disponibilità (archiviate) e limiti di paginazione', async () => {
  // Crea e pubblica una missione fotografica, poi la archivia per testare UNAVAILABLE.
  const photoDraft = await request('POST', '/api/quests', {
    title: 'Foto al 100% tramonto',
    summary: 'Scatta una foto sul lungomare.',
    category: 'Fotografia',
    mode: 'ORDINARY',
    locationName: 'Lungomare Caracciolo',
    objectives: [{ title: 'Scatto', description: 'Fotografa il mare al tramonto.' }]
  }, otherCookie);
  const photoId = photoDraft.body.quest.id;
  assert.equal((await request('POST', `/api/quests/${photoId}/publish`, {}, otherCookie)).response.status, 200);
  const archived = await request('POST', `/api/quests/${photoId}/archive`, {}, otherCookie);
  assert.equal(archived.response.status, 200);
  assert.equal(archived.body.quest.status, 'ARCHIVED');
  assert.equal(archived.body.quest.availability, 'UNAVAILABLE');
  assert.equal((await request('PATCH', `/api/quests/${photoId}`, { title: 'Dopo archivio' }, otherCookie)).response.status, 409);

  // Ricerca per parola chiave con carattere % letterale.
  const pctSearch = await request('GET', '/api/quests?availability=UNAVAILABLE&q=100%25');
  assert.equal(pctSearch.response.status, 200);
  assert.equal(pctSearch.body.quests.length, 1);
  assert.equal(pctSearch.body.quests[0].id, photoId);

  // Filtro categoria case-insensitive.
  const byCategory = await request('GET', '/api/quests?category=enigma');
  assert.equal(byCategory.response.status, 200);
  assert.equal(byCategory.body.quests.length, 1);
  assert.equal(byCategory.body.quests[0].category, 'Enigma');

  // Filtro disponibilità: AVAILABLE esclude archiviate, ALL include pubblicate + archiviate ma mai bozze.
  const availableOnly = await request('GET', '/api/quests?availability=AVAILABLE');
  assert.equal(availableOnly.body.quests.every((item) => item.status === 'PUBLISHED'), true);

  const allPublic = await request('GET', '/api/quests?availability=ALL');
  assert.equal(allPublic.body.quests.some((item) => item.status === 'ARCHIVED'), true);
  assert.equal(allPublic.body.quests.some((item) => item.status === 'DRAFT'), false);
  assert(allPublic.body.categories.includes('Cultura'));
  assert(allPublic.body.categories.includes('Enigma'));
  assert(allPublic.body.categories.includes('Fotografia'));

  // Filtro modalità e limiti di paginazione lato server.
  const secretOnly = await request('GET', '/api/quests?mode=SECRET_TIMED');
  assert.equal(secretOnly.response.status, 200);
  assert.equal(secretOnly.body.quests.every((item) => item.mode === 'SECRET_TIMED'), true);

  const pageOne = await request('GET', '/api/quests?availability=ALL&page=1&pageSize=2');
  assert.equal(pageOne.response.status, 200);
  assert.equal(pageOne.body.quests.length, 2);
  assert.equal(pageOne.body.total >= 3, true);

  for (const badQuery of ['?page=0', '?pageSize=0', '?pageSize=51', '?availability=DRAFT', '?mode=WRONG']) {
    assert.equal((await request('GET', `/api/quests${badQuery}`)).response.status, 400);
  }
});

it('garantisce salvataggi atomici in transazione per missione e obiettivi', async () => {
  const questsBefore = await Quest.count();
  const objectivesBefore = await Objective.count();

  // Simula un errore durante la bulkCreate degli obiettivi: anche la creazione della missione deve annullarsi.
  const originalBulkCreate = Objective.bulkCreate;
  Objective.bulkCreate = async () => {
    throw new Error('Errore simulato obiettivi');
  };
  try {
    const failed = await request('POST', '/api/quests', {
      title: 'Missione rollback',
      summary: 'Non deve restare nel database.',
      category: 'Natura',
      mode: 'ORDINARY',
      objectives: [{ title: 'Tappa 1', description: 'Descrizione 1' }]
    }, authorCookie);
    assert.equal(failed.response.status, 500);
  } finally {
    Objective.bulkCreate = originalBulkCreate;
  }

  assert.equal(await Quest.count(), questsBefore);
  assert.equal(await Objective.count(), objectivesBefore);
});

it('restituisce JSON 404 per rotte /api inesistenti senza trasformarle in HTML e serve index.html per le rotte SPA', async () => {
  const spaDir = await mkdtemp(path.join(directory, 'spa-'));
  await writeFile(path.join(spaDir, 'index.html'), '<!doctype html><title>SideQuest SPA</title>');
  const spaServer = createApp(spaDir).listen(0, '127.0.0.1');
  await once(spaServer, 'listening');
  const spaBase = `http://127.0.0.1:${spaServer.address().port}`;
  try {
    for (const spaRoute of ['/missioni', '/missioni/nuova', '/accedi', '/profilo', '/rotta-sconosciuta']) {
      const response = await fetch(spaBase + spaRoute);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') || '', /text\/html/);
      assert.match(await response.text(), /SideQuest SPA/);
    }
    const missingApi = await fetch(spaBase + '/api/rotte-inesistenti');
    assert.equal(missingApi.status, 404);
    assert.match(missingApi.headers.get('content-type') || '', /application\/json/);
    assert.equal((await missingApi.json()).error.code, 'NOT_FOUND');

    const unauthApi = await fetch(spaBase + '/api/quests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ title: 'X', summary: 'Y', category: 'Z', mode: 'ORDINARY' })
    });
    assert.equal(unauthApi.status, 401);
    assert.match(unauthApi.headers.get('content-type') || '', /application\/json/);
  } finally {
    await new Promise((resolve, reject) => spaServer.close((error) => error ? reject(error) : resolve()));
  }
});
