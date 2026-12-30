import { mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { UniqueConstraintError } from 'sequelize';
import { directory, preparaTest, request, cookieFrom } from './ambiente';
import type { VistaMissione } from '../src/services/MissioniService';
import { creaApplicazione } from '../src/app';
import { preparaSchema } from '../src/config/schema';
import { sequelize } from '../src/config/database';
import { Utente, Sessione, Missione, Obiettivo, Partecipazione } from '../src/models';

const password = 'Una passphrase sicura 2026';

describe('Missioni', () => {
  let autore: Pick<Utente, 'id' | 'email' | 'nickname'>;
  let altroUtente: typeof autore;
  let cookieAutore: string, cookieAltroUtente: string;

  beforeEach(async () => {
    await preparaTest();
    autore = (await request('POST', '/api/auth/register', {
      email: 'autore@example.test', nickname: 'AutoreUno', password
    })).body.user;
    altroUtente = (await request('POST', '/api/auth/register', {
      email: 'altro@example.test', nickname: 'AltroUtente', password
    })).body.user;

    cookieAutore = cookieFrom((await request('POST', '/api/auth/login', {
      email: autore.email, password
    })).response);
    cookieAltroUtente = cookieFrom((await request('POST', '/api/auth/login', {
      email: altroUtente.email, password
    })).response);
  });

  it('rifiuta creazione e gestione missioni senza sessione valida, con token falso, scaduto o disattivato', async () => {
    const datiValidi = {
      title: 'Passeggiata al porto',
      summary: 'Scopri i moli storici.',
      category: 'Esplorazione',
      mode: 'ORDINARIA'
    };

    expect((await request('POST', '/api/quests', datiValidi)).response.status).toBe(401);
    expect((await request('POST', '/api/quests', datiValidi, 'sidequest_session=falso')).response.status).toBe(401);
    expect((await request('POST', '/api/quests', datiValidi, `sidequest_session=${'a'.repeat(64)}`)).response.status).toBe(401);
    expect((await request('GET', '/api/quests/mine')).response.status).toBe(401);

    const utenteDiProva = (await request('POST', '/api/auth/register', {
      email: 'scaduto@example.test', nickname: 'UtenteScaduto', password
    })).body.user;
    const cookieScaduto = cookieFrom((await request('POST', '/api/auth/login', {
      email: utenteDiProva.email, password
    })).response);
    await Sessione.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { userId: utenteDiProva.id } });
    expect((await request('POST', '/api/quests', datiValidi, cookieScaduto)).response.status).toBe(401);

    const cookieDisattivato = cookieFrom((await request('POST', '/api/auth/login', {
      email: utenteDiProva.email, password
    })).response);
    await Utente.update({ isActive: false }, { where: { id: utenteDiProva.id } });
    expect((await request('POST', '/api/quests', datiValidi, cookieDisattivato)).response.status).toBe(401);
  });

  it('verifica origine e header X-Requested-With sulle scritture delle missioni', async () => {
    const payload = {
      title: 'Sfida CSRF',
      summary: 'Non deve passare senza header.',
      category: 'Cultura',
      mode: 'ORDINARIA'
    };
    expect((await request('POST', '/api/quests', payload, cookieAutore, { 'X-Requested-With': '' })).response.status).toBe(403);
    expect((await request('POST', '/api/quests', payload, cookieAutore, { Origin: 'https://evil.example' })).response.status).toBe(403);
  });

  it('pubblica, accetta e archivia anche senza un corpo JSON, mantenendo i controlli di accesso', async () => {
    const bozza = await request('POST', '/api/quests', {
      title: 'Il porto', summary: 'Una passeggiata', category: 'Storia', mode: 'ORDINARIA',
      objectives: [{ title: 'Sul molo', description: 'Cerca il faro.' }]
    }, cookieAutore);
    const url = `/api/quests/${bozza.body.quest.id}`;
    expect((await request('POST', url + '/publish', { status: 'PUBBLICATA' }, cookieAutore)).response.status).toBe(400);
    expect((await request('POST', url + '/publish', undefined, cookieAutore)).response.status).toBe(200);
    expect((await request('POST', url + '/accept')).response.status).toBe(401);
    expect((await request('POST', url + '/accept', undefined, cookieAltroUtente)).response.status).toBe(200);
    expect((await request('POST', url + '/archive', undefined, cookieAltroUtente)).response.status).toBe(403);
    expect((await request('POST', url + '/archive', { authorId: altroUtente.id }, cookieAutore)).response.status).toBe(400);
    expect((await request('POST', url + '/archive', undefined, cookieAutore)).response.status).toBe(200);
  });

  it('salva venti obiettivi con caratteri accentati e limita le richieste troppo grandi', async () => {
    const obiettivi = Array.from({ length: 20 }, (_, i) => ({
      title: 'Tappa ' + (i + 1), description: 'è'.repeat(1000)
    }));
    const risposta = await request('POST', '/api/quests', {
      title: 'Il percorso', summary: 'Passeggiata', category: 'Storia', mode: 'ORDINARIA', objectives: obiettivi
    }, cookieAutore);
    expect(risposta.response.status).toBe(201);
    expect(risposta.body.quest?.objectivesCount).toBe(20);
    const troppoGrande = await request('POST', '/api/quests', { summary: 'x'.repeat(130 * 1024) }, cookieAutore);
    expect(troppoGrande.response.status).toBe(413);
  });

  it('crea una bozza con autore ricavato dalla sessione, associazioni Sequelize funzionanti e coordinate zero preservate', async () => {
    for (const campiVietati of [
      { authorId: altroUtente.id },
      { creatorId: altroUtente.id },
      { status: 'PUBBLICATA' },
      { role: 'ADMIN' }
    ]) {
      const rifiutata = await request('POST', '/api/quests', {
        title: 'Tentativo spoofing',
        summary: 'Presentazione.',
        category: 'Cultura',
        mode: 'ORDINARIA',
        ...campiVietati
      }, cookieAutore);
      expect(rifiutata.response.status).toBe(400);
    }

    const creazione = await request('POST', '/api/quests', {
      title: '  Null Island  ',
      summary: '  Missione esattamente sulle coordinate 0, 0.  ',
      category: '  Esplorazione  ',
      mode: 'ORDINARIA',
      latitude: 0,
      longitude: 0,
      locationName: '  Equatore e meridiano zero  ',
      participationConditions: '  Nessun requisito speciale  ',
      points: 150,
      objectives: [
        { title: '  Prima tappa  ', description: '  Osserva la mappa.  ' },
        { title: 'Seconda tappa', description: 'Annota il punto.' }
      ]
    }, cookieAutore);

    expect(creazione.response.status).toBe(201);
    const quest = creazione.body.quest;
    expect(typeof quest.id).toBe('number');
    expect(quest.authorId).toBe(autore.id);
    expect(quest.author.nickname).toBe(autore.nickname);
    expect(quest.author.email).toBeUndefined();
    expect(quest.status).toBe('BOZZA');
    expect(quest.availability).toBeNull();
    expect(quest.title).toBe('Null Island');
    expect(quest.latitude).toBe(0);
    expect(quest.longitude).toBe(0);
    expect(quest.objectives.length).toBe(2);
    expect(quest.objectives[0].orderIndex).toBe(1);
    expect(quest.objectives[1].orderIndex).toBe(2);

    const missioneSalvata = await Missione.findByPk(quest.id, { rejectOnEmpty: true });
    const autoreSalvato = await missioneSalvata.getAuthor();
    expect(autoreSalvato?.id).toBe(autore.id);
    const utenteSalvato = await Utente.findByPk(autore.id, { rejectOnEmpty: true });
    const missioniCreate = await utenteSalvato.getCreatedQuests();
    expect(missioniCreate.some((elemento) => elemento.id === quest.id)).toBeTrue();
    const obiettivi = await missioneSalvata.getObjectives();
    expect(obiettivi.length).toBe(2);
  });

  it('valida rigorosamente input, coordinate fuori intervallo, coppia incompleta e durata errata', async () => {
    const datiIniziali = {
      title: 'Missione valida',
      summary: 'Presentazione valida',
      category: 'Fotografia',
      mode: 'ORDINARIA'
    };

    const casiNonValidi = [
      { ...datiIniziali, title: '   ' },
      { ...datiIniziali, summary: '   ' },
      { ...datiIniziali, category: '   ' },
      { ...datiIniziali, title: 'a'.repeat(121) },
      { ...datiIniziali, mode: 'INESISTENTE' },
      { ...datiIniziali, durationMinutes: 20 },
      { ...datiIniziali, mode: 'SEGRETA_A_TEMPO' },
      { ...datiIniziali, mode: 'SEGRETA_A_TEMPO', durationMinutes: 0 },
      { ...datiIniziali, mode: 'SEGRETA_A_TEMPO', durationMinutes: -10 },
      { ...datiIniziali, mode: 'SEGRETA_A_TEMPO', durationMinutes: 12.5 },
      { ...datiIniziali, mode: 'SEGRETA_A_TEMPO', durationMinutes: 1441 },
      { ...datiIniziali, latitude: 100, longitude: 14 },
      { ...datiIniziali, latitude: 40, longitude: 999 },
      { ...datiIniziali, latitude: 40.8, longitude: null },
      { ...datiIniziali, latitude: null, longitude: 14.2 },
      { ...datiIniziali, latitude: '40.8', longitude: '14.2' },
      { ...datiIniziali, points: 5 },
      { ...datiIniziali, objectives: [{ title: '   ', description: 'Desc' }] }
    ];

    const numeroIniziale = await Missione.count();
    for (const datiNonValidi of casiNonValidi) {
      const risultato = await request('POST', '/api/quests', datiNonValidi, cookieAutore);
      expect(risultato.response.status).withContext(`Atteso 400 per ${JSON.stringify(datiNonValidi)}`).toBe(400);
    }
    expect(await Missione.count()).toBe(numeroIniziale);
  });

  it('esclude le bozze dalle route pubbliche e impedisce lettura o modifica di bozze altrui', async () => {
    const creazione = await request('POST', '/api/quests', {
      title: 'Bozza riservata',
      summary: 'Ancora in lavorazione.',
      category: 'Enigma',
      mode: 'ORDINARIA'
    }, cookieAutore);
    expect(creazione.response.status).toBe(201);
    const idBozza = creazione.body.quest.id;

    for (const query of ['', '?availability=DISPONIBILE', '?availability=NON_DISPONIBILE', '?availability=TUTTE']) {
      const elencoPubblico = await request('GET', `/api/quests${query}`);
      expect(elencoPubblico.response.status).toBe(200);
      expect(elencoPubblico.body.quests.some((elemento: VistaMissione) => elemento.id === idBozza)).toBeFalse();
    }

    expect((await request('GET', `/api/quests/${idBozza}`)).response.status).toBe(404);
    expect((await request('GET', `/api/quests/${idBozza}`, undefined, cookieAltroUtente)).response.status).toBe(404);
    expect((await request('PATCH', `/api/quests/${idBozza}`, { title: 'Rubata' }, cookieAltroUtente)).response.status).toBe(403);
    expect((await request('POST', `/api/quests/${idBozza}/publish`, {}, cookieAltroUtente)).response.status).toBe(403);

    const dettaglioAutore = await request('GET', `/api/quests/${idBozza}`, undefined, cookieAutore);
    expect(dettaglioAutore.response.status).toBe(200);
    expect(dettaglioAutore.body.quest.id).toBe(idBozza);

    const mieMissioni = await request('GET', '/api/quests/mine', undefined, cookieAutore);
    expect(mieMissioni.response.status).toBe(200);
    expect(mieMissioni.body.quests.some((elemento: VistaMissione) => elemento.id === idBozza)).toBeTrue();

    const missioniAltroUtente = await request('GET', '/api/quests/mine', undefined, cookieAltroUtente);
    expect(missioniAltroUtente.response.status).toBe(200);
    expect(missioniAltroUtente.body.quests.some((elemento: VistaMissione) => elemento.id === idBozza)).toBeFalse();
  });

  it('rifiuta pubblicazione senza obiettivi, pubblica con dati completi e blocca modifiche con partecipanti', async () => {
    const creazione = await request('POST', '/api/quests', {
      title: 'Sfida culturale',
      summary: 'Visita una biblioteca storica.',
      category: 'Cultura',
      mode: 'ORDINARIA',
      locationName: 'Napoli Centro'
    }, cookieAutore);
    const questId = creazione.body.quest.id;

    const senzaObiettivi = await request('POST', `/api/quests/${questId}/publish`, {}, cookieAutore);
    expect(senzaObiettivi.response.status).toBe(400);
    expect(senzaObiettivi.body.error.code).toBe('INCOMPLETE_QUEST');

    const modifica = await request('PATCH', `/api/quests/${questId}`, {
      objectives: [
        { title: 'Trova l’ingresso', description: 'Raggiungi il portone principale.' },
        { title: 'Annota la data', description: 'Leggi la targa commemorativa.' }
      ]
    }, cookieAutore);
    expect(modifica.response.status).toBe(200);
    expect(modifica.body.quest.objectives.length).toBe(2);

    const pubblicazione = await request('POST', `/api/quests/${questId}/publish`, {}, cookieAutore);
    expect(pubblicazione.response.status).toBe(200);
    expect(pubblicazione.body.quest.status).toBe('PUBBLICATA');
    expect(pubblicazione.body.quest.availability).toBe('DISPONIBILE');

    expect((await request('POST', `/api/quests/${questId}/publish`, {}, cookieAutore)).response.status).toBe(409);

    expect((await request('PATCH', `/api/quests/${questId}`, { objectives: [] }, cookieAutore)).response.status).toBe(400);
    const modificaPrimaDiAccettare = await request('PATCH', `/api/quests/${questId}`, {
      title: 'Sfida culturale aggiornata'
    }, cookieAutore);
    expect(modificaPrimaDiAccettare.response.status).toBe(200);
    expect(modificaPrimaDiAccettare.body.quest.title).toBe('Sfida culturale aggiornata');

    await Partecipazione.create({
      userId: altroUtente.id,
      questId,
      status: 'IN_CORSO',
      acceptedAt: new Date()
    });
    const modificaVietata = await request('PATCH', `/api/quests/${questId}`, {
      title: 'Modifica tardiva'
    }, cookieAutore);
    expect(modificaVietata.response.status).toBe(409);
    expect(modificaVietata.body.error.code).toBe('QUEST_HAS_PARTICIPANTS');

    const verificaAutore = await request('GET', `/api/quests/${questId}`, undefined, cookieAutore);
    expect(verificaAutore.body.quest.canEdit).toBeFalse();
    expect(verificaAutore.body.quest.participantsCount).toBe(1);
  });

  it('nasconde gli obiettivi delle missioni segrete nelle risposte pubbliche ma li mostra all’autore', async () => {
    const bozzaSegreta = await request('POST', '/api/quests', {
      title: 'Enigma del chiostro',
      summary: 'Una sfida rapida di venti minuti nel centro antico.',
      category: 'Enigma',
      mode: 'SEGRETA_A_TEMPO',
      durationMinutes: 20,
      locationName: 'Santa Chiara',
      participationConditions: 'Portare un taccuino.',
      objectives: [
        { title: 'SegretoUno', description: 'Testo segreto della prima tappa.' },
        { title: 'SegretoDue', description: 'Testo segreto della seconda tappa.' }
      ]
    }, cookieAutore);
    expect(bozzaSegreta.response.status).toBe(201);
    const idSegreta = bozzaSegreta.body.quest.id;

    const pubblicazione = await request('POST', `/api/quests/${idSegreta}/publish`, {}, cookieAutore);
    expect(pubblicazione.response.status).toBe(200);

    for (const cookieSessione of [undefined, cookieAltroUtente]) {
      const elenco = await request('GET', '/api/quests?q=chiostro', undefined, cookieSessione);
      expect(elenco.response.status).toBe(200);
      expect(elenco.body.quests.length).toBe(1);
      const inElenco = elenco.body.quests[0];
      expect(inElenco.objectivesHidden).toBeTrue();
      expect(inElenco.objectivesCount).toBe(2);
      expect(inElenco.objectives).toEqual([]);
      expect(inElenco.durationMinutes).toBe(20);
      expect(JSON.stringify(elenco.body).includes('SegretoUno')).toBeFalse();

      const dettaglio = await request('GET', `/api/quests/${idSegreta}`, undefined, cookieSessione);
      expect(dettaglio.response.status).toBe(200);
      expect(dettaglio.body.quest.objectivesHidden).toBeTrue();
      expect(dettaglio.body.quest.objectives).toEqual([]);
      expect(JSON.stringify(dettaglio.body).includes('Testo segreto')).toBeFalse();
    }

    const dettaglioAutore = await request('GET', `/api/quests/${idSegreta}`, undefined, cookieAutore);
    expect(dettaglioAutore.response.status).toBe(200);
    expect(dettaglioAutore.body.quest.objectivesHidden).toBeFalse();
    expect(dettaglioAutore.body.quest.objectives.length).toBe(2);
    expect(dettaglioAutore.body.quest.objectives[0].title).toBe('SegretoUno');
  });

  it('supporta ricerca, filtri per categoria, modalità e disponibilità (archiviate) e limiti di paginazione', async () => {
    await Missione.bulkCreate([
      { authorId: autore.id, title: 'Biblioteca', summary: 'Cerca un libro', category: 'Cultura', mode: 'ORDINARIA', status: 'PUBBLICATA' },
      { authorId: autore.id, title: 'Indizio', summary: 'Trova la targa', category: 'Enigma', mode: 'SEGRETA_A_TEMPO',
        durationMinutes: 10, status: 'PUBBLICATA' },
      { authorId: autore.id, title: 'Bozza', summary: 'Da completare', category: 'Cultura', mode: 'ORDINARIA', status: 'BOZZA' }
    ]);
    const bozzaFoto = await request('POST', '/api/quests', {
      title: 'Foto al 100% tramonto',
      summary: 'Scatta una foto sul lungomare.',
      category: 'Fotografia',
      mode: 'ORDINARIA',
      locationName: 'Lungomare Caracciolo',
      objectives: [{ title: 'Scatto', description: 'Fotografa il mare al tramonto.' }]
    }, cookieAltroUtente);
    const idFoto = bozzaFoto.body.quest.id;
    expect((await request('POST', `/api/quests/${idFoto}/publish`, {}, cookieAltroUtente)).response.status).toBe(200);
    const archiviazione = await request('POST', `/api/quests/${idFoto}/archive`, {}, cookieAltroUtente);
    expect(archiviazione.response.status).toBe(200);
    expect(archiviazione.body.quest.status).toBe('ARCHIVIATA');
    expect(archiviazione.body.quest.availability).toBe('NON_DISPONIBILE');
    expect((await request('PATCH', `/api/quests/${idFoto}`, { title: 'Dopo archivio' }, cookieAltroUtente)).response.status).toBe(409);

    // Il simbolo % va cercato alla lettera.
    const ricercaPercentuale = await request('GET', '/api/quests?availability=NON_DISPONIBILE&q=100%25');
    expect(ricercaPercentuale.response.status).toBe(200);
    expect(ricercaPercentuale.body.quests.length).toBe(1);
    expect(ricercaPercentuale.body.quests[0].id).toBe(idFoto);

    const perCategoria = await request('GET', '/api/quests?category=enigma');
    expect(perCategoria.response.status).toBe(200);
    expect(perCategoria.body.quests.length).toBe(1);
    expect(perCategoria.body.quests[0].category).toBe('Enigma');

    const soloDisponibili = await request('GET', '/api/quests?availability=DISPONIBILE');
    expect(soloDisponibili.body.quests.length).toBe(2);
    expect(soloDisponibili.body.quests.every((elemento: VistaMissione) => elemento.status === 'PUBBLICATA')).toBeTrue();

    const tuttePubbliche = await request('GET', '/api/quests?availability=TUTTE');
    expect(tuttePubbliche.body.quests.some((elemento: VistaMissione) => elemento.status === 'ARCHIVIATA')).toBeTrue();
    expect(tuttePubbliche.body.quests.some((elemento: VistaMissione) => elemento.status === 'BOZZA')).toBeFalse();
    expect(tuttePubbliche.body.categories.includes('Cultura')).toBeTrue();
    expect(tuttePubbliche.body.categories.includes('Enigma')).toBeTrue();
    expect(tuttePubbliche.body.categories.includes('Fotografia')).toBeTrue();

    const soloSegrete = await request('GET', '/api/quests?mode=SEGRETA_A_TEMPO');
    expect(soloSegrete.response.status).toBe(200);
    expect(soloSegrete.body.quests.length).toBe(1);
    expect(soloSegrete.body.quests.every((elemento: VistaMissione) => elemento.mode === 'SEGRETA_A_TEMPO')).toBeTrue();

    const primaPagina = await request('GET', '/api/quests?availability=TUTTE&page=1&pageSize=2');
    expect(primaPagina.response.status).toBe(200);
    expect(primaPagina.body.quests.length).toBe(2);
    expect(primaPagina.body.total).toBe(3);

    for (const queryNonValida of [
      '?page=0', '?pageSize=0', '?pageSize=51', '?availability=BOZZA', '?mode=WRONG',
      '?page=1e2', '?category=Cultura&category=Enigma', '?q[termine]=porto', '?pageSize[]=10'
    ]) {
      expect((await request('GET', `/api/quests${queryNonValida}`)).response.status).toBe(400);
    }
  });

  it('garantisce salvataggi atomici in transazione per missione e obiettivi', async () => {
    const numeroMissioni = await Missione.count();
    const numeroObiettivi = await Obiettivo.count();

    const errore = new Error('Errore simulato obiettivi');
    spyOn(Obiettivo, 'bulkCreate').and.rejectWith(errore);
    const log = spyOn(console, 'error');
    const fallita = await request('POST', '/api/quests', {
      title: 'Missione rollback',
      summary: 'Non deve restare nel database.',
      category: 'Natura',
      mode: 'ORDINARIA',
      objectives: [{ title: 'Tappa 1', description: 'Descrizione 1' }]
    }, cookieAutore);
    expect(fallita.response.status).toBe(500);
    expect(log).toHaveBeenCalledWith(jasmine.any(String), errore);
    expect(await Missione.count()).toBe(numeroMissioni);
    expect(await Obiettivo.count()).toBe(numeroObiettivi);
  });

  it('traduce i vecchi stati senza riaprire le bozze o far ripartire il timer', async () => {
    const dati = {
      authorId: autore.id, title: 'Enigma', summary: 'Cerca un dettaglio.',
      category: 'Storia', mode: 'SEGRETA_A_TEMPO' as const, durationMinutes: 10
    };
    const bozza = await Missione.create(dati);
    const pubblicata = await Missione.create(dati);
    const archiviata = await Missione.create(dati);
    const scadenza = new Date(Date.now() + 600_000);
    await Partecipazione.create({
      userId: altroUtente.id, questId: pubblicata.id, acceptedAt: new Date(), expiresAt: scadenza
    });

    // Riproduce i valori salvati prima della traduzione.
    await sequelize.query("UPDATE quests SET mode = 'SECRET_TIMED', status = 'DRAFT'");
    await sequelize.query("UPDATE quests SET status = 'PUBLISHED' WHERE id = ?", { replacements: [pubblicata.id] });
    await sequelize.query("UPDATE quests SET status = 'ARCHIVED' WHERE id = ?", { replacements: [archiviata.id] });
    await sequelize.query("UPDATE participations SET status = 'IN_PROGRESS'");
    await preparaSchema();
    await preparaSchema();

    expect((await bozza.reload()).status).toBe('BOZZA');
    expect((await archiviata.reload()).status).toBe('ARCHIVIATA');
    expect((await request('GET', '/api/quests/' + bozza.id)).response.status).toBe(404);
    const risposta = await request('GET', '/api/quests/' + pubblicata.id, undefined, cookieAltroUtente);
    const missione = risposta.body.quest;
    expect(missione.mode).toBe('SEGRETA_A_TEMPO');
    expect(missione.status).toBe('PUBBLICATA');
    expect(missione.participation.status).toBe('IN_CORSO');
    expect(missione.participation.expiresAt).toBe(scadenza.toISOString());
    const elenco = await request('GET', '/api/quests?mode=SECRET_TIMED&availability=AVAILABLE');
    expect(elenco.body.quests.map((elemento: VistaMissione) => elemento.id)).toEqual([pubblicata.id]);
  });

  it('annulla la migrazione al primo errore e riprende al successivo avvio', async () => {
    const missioni = await Missione.bulkCreate(['Prima', 'Seconda', 'Terza'].map(title => ({
      authorId: autore.id, title, summary: 'Vecchia missione', category: 'Storia', mode: 'ORDINARIA'
    })));
    const ids = missioni.map(missione => missione.id);
    const where = { id: ids };
    await Missione.update({ searchText: null }, { where });

    const aggiorna = Missione.prototype.update;
    const modifica = spyOn(Missione.prototype, 'update').and.callFake(function (this: Missione, ...args: Parameters<typeof aggiorna>) {
      if (this.id === ids[1]) throw new Error('Errore di scrittura');
      return aggiorna.apply(this, args);
    });
    await expectAsync(preparaSchema()).toBeRejectedWithError(
      `Aggiornamento della ricerca fallito per la missione ${ids[1]}`
    );
    expect(modifica).toHaveBeenCalledTimes(2);
    expect(await Missione.count({ where: { ...where, searchText: null } })).toBe(3);

    modifica.and.callThrough();
    await preparaSchema();
    const aggiornate = await Missione.findAll({ where, order: [['id', 'ASC']] });
    expect(aggiornate.map(missione => missione.searchText?.title)).toEqual(['prima', 'seconda', 'terza']);
  });

  it('serve la presentazione nelle route del catalogo, l’app nelle altre pagine e JSON per le API', async () => {
    const spaDir = await mkdtemp(path.join(directory, 'spa-'));
    await writeFile(path.join(spaDir, 'index.html'), `<!doctype html>
      <!-- metadati-missioni --><title>Missioni sulla mappa</title><link rel="canonical" href="/missioni"><!-- /metadati-missioni -->
      <app-radice><!-- presentazione-missioni --><h1>Missioni sulla mappa</h1><!-- /presentazione-missioni --></app-radice>
      <script src="main.js" type="module"></script>`);
    const spaServer = creaApplicazione(spaDir).listen(0, '127.0.0.1');
    await once(spaServer, 'listening');
    const spaBase = `http://127.0.0.1:${(spaServer.address() as AddressInfo).port}`;
    try {
      for (const spaRoute of ['/', '/missioni', '/missioni?category=Cultura']) {
        const response = await fetch(spaBase + spaRoute);
        expect(response.status).toBe(200);
        const html = await response.text();
        expect(html).toMatch(/rel="canonical" href="\/missioni"/);
        expect(html).toMatch(/<h1>Missioni sulla mappa<\/h1>/);
      }
      for (const spaRoute of ['/missioni/1', '/missioni/nuova', '/accedi', '/profilo', '/route-sconosciuta']) {
        const response = await fetch(spaBase + spaRoute);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type') || '').toMatch(/text\/html/);
        const html = await response.text();
        expect(html).toMatch(/<title>SideQuest<\/title>/);
        expect(html).toMatch(/src="main\.js"/);
        expect(html).not.toMatch(/rel="canonical"|<h1>Missioni sulla mappa/);
      }
      for (const risorsa of ['/main-INESISTE.js', '/styles.css', '/media/icona.svg']) {
        const risposta = await fetch(spaBase + risorsa);
        expect(risposta.status).toBe(404);
        expect(risposta.headers.get('content-type')).not.toContain('text/html');
      }
      const apiInesistente = await fetch(spaBase + '/api/route-inesistenti');
      expect(apiInesistente.status).toBe(404);
      expect(apiInesistente.headers.get('content-type') || '').toMatch(/application\/json/);
      expect((await apiInesistente.json()).error.code).toBe('NOT_FOUND');

      const senzaAccesso = await fetch(spaBase + '/api/quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ title: 'X', summary: 'Y', category: 'Z', mode: 'ORDINARIA' })
      });
      expect(senzaAccesso.status).toBe(401);
      expect(senzaAccesso.headers.get('content-type') || '').toMatch(/application\/json/);
    } finally {
      await new Promise<void>((resolve, reject) => spaServer.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('aggiunge il vincolo alle partecipazioni esistenti senza perdere la prima accettazione', async () => {
    const bozza = await request('POST', '/api/quests', {
      title: 'Il campanile', summary: 'Cerca il campanile.', category: 'Storia', mode: 'ORDINARIA',
      objectives: [{ title: 'La data', description: 'Leggi la data sulla porta.' }]
    }, cookieAutore);
    const questId = bozza.body.quest.id;
    await request('POST', `/api/quests/${questId}/publish`, {}, cookieAutore);

    // Simula un database precedente all'indice univoco.
    await sequelize.getQueryInterface().removeIndex('participations', 'partecipazione_unica');
    const dati = { questId, userId: altroUtente.id, acceptedAt: new Date() };
    const prima = await Partecipazione.create(dati);
    await preparaSchema();

    await expectAsync(Partecipazione.create(dati)).toBeRejectedWithError(UniqueConstraintError);
    const salvata = await Partecipazione.findByPk(prima.id, { rejectOnEmpty: true });
    expect(salvata.acceptedAt).toEqual(dati.acceptedAt);
  });

  it('avvia una sola volta il timer server e svela gli obiettivi al partecipante fino alla scadenza', async () => {
    const bozza = await request('POST', '/api/quests', {
      title: 'Enigma con timer', summary: 'Cerca un dettaglio nel centro antico.', category: 'Enigma',
      mode: 'SEGRETA_A_TEMPO', durationMinutes: 5,
      objectives: [{ title: 'Indizio riservato', description: 'Osserva la facciata.' }]
    }, cookieAutore);
    expect(bozza.response.status).toBe(201);
    const id = bozza.body.quest.id;
    const route = `/api/quests/${id}`;
    const urlAccettazione = `${route}/accept`;
    expect((await request('POST', urlAccettazione, {}, cookieAltroUtente)).response.status).toBe(404);
    expect((await request('POST', `${route}/publish`, {}, cookieAutore)).response.status).toBe(200);
    expect((await request('POST', urlAccettazione, {})).response.status).toBe(401);
    expect((await request('POST', urlAccettazione, {}, cookieAutore)).response.status).toBe(403);
    expect((await request('POST', urlAccettazione, { expiresAt: '2100-01-01' }, cookieAltroUtente)).response.status).toBe(400);
    expect((await request('GET', route, undefined, cookieAltroUtente)).body.quest.objectives).toEqual([]);

    const risultati = await Promise.all([request('POST', urlAccettazione, {}, cookieAltroUtente), request('POST', urlAccettazione, {}, cookieAltroUtente)]);
    const where = { userId: altroUtente.id, questId: id };
    expect(await Partecipazione.count({ where })).toBe(1);
    const { acceptedAt, expiresAt } = risultati[0].body.quest.participation;
    expect(Date.parse(expiresAt) - Date.parse(acceptedAt)).toBe(5 * 60_000);
    for (const { response, body: { quest } } of risultati) {
      expect(response.status).toBe(200);
      expect(quest.participation.status).toBe('IN_CORSO');
      expect(quest.participation.expiresAt).toBe(expiresAt);
      expect(Date.parse(quest.participation.serverNow) >= Date.parse(acceptedAt)).toBeTrue();
      expect(quest.objectivesHidden).toBeFalse();
      expect(quest.objectives[0].title).toBe('Indizio riservato');
    }

    const ripresa = (await request('GET', route, undefined, cookieAltroUtente)).body.quest;
    expect(ripresa.participation.expiresAt).toBe(expiresAt);
    const dettaglioPubblico = (await request('GET', route)).body.quest;
    expect(dettaglioPubblico.participation).toBeUndefined();
    expect(dettaglioPubblico.objectives).toEqual([]);
    const elencoPubblico = await request('GET', '/api/quests?q=Enigma%20con%20timer', undefined, cookieAltroUtente);
    expect(elencoPubblico.body.quests[0].participation).toBeUndefined();
    expect(elencoPubblico.body.quests[0].objectives).toEqual([]);

    const scadenzaPassata = new Date(Date.now() - 1000);
    await Partecipazione.update({ expiresAt: scadenzaPassata }, { where });
    const scaduta = (await request('GET', route, undefined, cookieAltroUtente)).body.quest;
    expect(scaduta.participation.status).toBe('SCADUTA');
    expect(scaduta.objectives).toEqual([]);
    expect(scaduta.objectivesHidden).toBeTrue();
    expect((await Partecipazione.findOne({ where, rejectOnEmpty: true })).status).toBe('SCADUTA');
    const nuovoTentativo = (await request('POST', urlAccettazione, {}, cookieAltroUtente)).body.quest;
    expect(nuovoTentativo.participation.expiresAt).toBe(scadenzaPassata.toISOString());
    expect(nuovoTentativo.participation.status).toBe('SCADUTA');
  });

  it('consente di accettare missioni ordinarie senza scadenza e rifiuta quelle archiviate', async () => {
    const payload = {
      title: 'Missione ordinaria', summary: 'Missione senza limite di tempo.', category: 'Cultura',
      mode: 'ORDINARIA', objectives: [{ title: 'Obiettivo', description: 'Descrizione' }]
    };
    const disponibile = (await request('POST', '/api/quests', payload, cookieAutore)).body.quest;
    const archiviata = (await request('POST', '/api/quests', payload, cookieAutore)).body.quest;
    for (const { id } of [disponibile, archiviata]) {
      expect((await request('POST', `/api/quests/${id}/publish`, {}, cookieAutore)).response.status).toBe(200);
    }
    expect((await request('POST', `/api/quests/${archiviata.id}/archive`, {}, cookieAutore)).response.status).toBe(200);
    expect((await request('POST', `/api/quests/${archiviata.id}/accept`, {}, cookieAltroUtente)).response.status).toBe(409);
    const { response, body: { quest } } = await request('POST', `/api/quests/${disponibile.id}/accept`, {}, cookieAltroUtente);
    expect(response.status).toBe(200);
    expect(quest.participation.status).toBe('IN_CORSO');
    expect(quest.participation.expiresAt).toBeNull();
    expect(quest.objectives.length).toBe(1);
  });

  it('trova maiuscole e accenti nelle parole chiave e nelle categorie anche dopo una modifica', async () => {
    const { response, body: { quest } } = await request('POST', '/api/quests', {
      title: 'Tour della CITTÀ', summary: 'Una sosta al CAFFÈ', category: 'ATTIVITÀ', mode: 'ORDINARIA',
      locationName: 'Piazza UNITÀ', objectives: [{ title: 'Tappa', description: 'Raggiungi la piazza.' }]
    }, cookieAutore);
    expect(response.status).toBe(201);
    expect((await request('POST', `/api/quests/${quest.id}/publish`, {}, cookieAutore)).response.status).toBe(200);

    async function cerca(filtri: Record<string, string>) {
      const risultato = await request('GET', `/api/quests?${new URLSearchParams(filtri)}`);
      expect(risultato.response.status).toBe(200);
      return risultato.body.quests.map((elemento: VistaMissione) => elemento.id);
    }

    for (const q of ['città', 'citta\u0300', 'caffè', 'attività', 'unità']) {
      expect(await cerca({ q, category: 'attivita\u0300' })).toEqual([quest.id]);
    }
    expect(await cerca({ q: 'caffé' })).toEqual([]);

    const modificata = await request('PATCH', `/api/quests/${quest.id}`, {
      title: 'Tour al MUSEO', category: 'NOVITÀ', locationName: null
    }, cookieAutore);
    expect(modificata.response.status).toBe(200);
    expect(await cerca({ q: 'città' })).toEqual([]);
    expect(await cerca({ q: 'unità' })).toEqual([]);
    expect(await cerca({ category: 'attività' })).toEqual([]);
    expect(await cerca({ q: 'museo', category: 'novità' })).toEqual([quest.id]);
  });

  it('raggruppa le categorie equivalenti e pagina le missioni senza spezzare gli obiettivi', async () => {
    for (const category of ['Attività', 'attivita\u0300', 'ATTIVITÀ']) {
      const bozza = await request('POST', '/api/quests', {
        title: 'Al museo', summary: 'Visita le sale', category, mode: 'ORDINARIA',
        objectives: [{ title: 'Prima', description: 'Trova il quadro.' }, { title: 'Seconda', description: 'Cerca il vaso.' }]
      }, cookieAutore);
      await request('POST', `/api/quests/${bozza.body.quest.id}/publish`, {}, cookieAutore);
    }

    const { body } = await request('GET', '/api/quests?category=attivit%C3%A0&pageSize=1&page=2');
    expect(body.categories.length).toBe(1);
    expect(body.total).toBe(3);
    expect(body.quests.length).toBe(1);
    expect(body.quests[0].objectives.map((o: { title: string }) => o.title)).toEqual(['Prima', 'Seconda']);
  });
});
