import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { directory, preparaTest, request, cookieFrom } from './ambiente';
import { Utente, Sessione } from '../src/models';
import { improntaSessione, AccountService } from '../src/services/AccountService';

const password = 'Una passphrase per i test 2026';
const accountService = new AccountService();

async function accedi(utente: Pick<Utente, 'email'>) {
  const { response } = await request('POST', '/api/auth/login', { email: utente.email, password });
  expect(response.status).toBe(200);
  return cookieFrom(response);
}

async function creaSecondoUtente() {
  const risultato = await request('POST', '/api/auth/register', {
    email: 'second@example.test', nickname: 'Secondo', password
  });
  expect(risultato.response.status).toBe(201);
  return risultato.body.user;
}

async function creaAdmin() {
  return accountService.creaUtente({ email: 'admin@example.test', nickname: 'Amministratore', password }, 'ADMIN');
}

function eseguiScript(name: string, env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [path.resolve(__dirname, `../dist/scripts/${name}.js`)], {
    env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true
  });
}

describe('Account', () => {
  beforeEach(preparaTest);

  it('registra un account normale e non restituisce password o hash', async () => {
    const risultato = await request('POST', '/api/auth/register', {
      email: '  Explorer@Example.test ', nickname: 'Explorer', password
    });
    expect(risultato.response.status).toBe(201);
    const esploratore = risultato.body.user;
    expect(esploratore.email).toBe('explorer@example.test');
    expect(esploratore.role).toBe('USER');
    expect(esploratore.isActive).toBeTrue();
    expect(esploratore.score).toBe(0);
    expect(esploratore.passwordHash).toBeUndefined();
    expect(esploratore.password).toBeUndefined();
    const salvato = await Utente.findByPk(esploratore.id, { rejectOnEmpty: true });
    expect(salvato.passwordHash).toMatch(/^scrypt\$/);
    expect(salvato.passwordHash).not.toBe(password);
    expect(risultato.response.headers.get('set-cookie')).toBeNull();
  });

  describe('Con un utente registrato', () => {
    let esploratore: Utente;

    beforeEach(async () => {
      esploratore = await accountService.creaUtente({ email: 'explorer@example.test', nickname: 'Explorer', password });
    });

    it('distingue la visita anonima dalla lettura del profilo protetto', async () => {
      const sessione = await request('GET', '/api/auth/session');
      expect(sessione.response.status).toBe(200);
      expect(sessione.response.headers.get('cache-control')).toBe('no-store');
      expect(sessione.body).toEqual({ user: null });
      expect((await request('GET', '/api/users/me')).response.status).toBe(401);

      const cookie = await accedi(esploratore);
      const attiva = await request('GET', '/api/auth/session', undefined, cookie);
      expect(attiva.body.user.id).toBe(esploratore.id);
      expect(attiva.body.user.passwordHash).toBeUndefined();
      await request('POST', '/api/auth/logout', {}, cookie);
      expect((await request('GET', '/api/auth/session', undefined, cookie)).body).toEqual({ user: null });
    });

    it('rifiuta duplicati e il ruolo indicato nella registrazione pubblica', async () => {
      expect((await request('POST', '/api/auth/register', {
        email: 'EXPLORER@example.test', nickname: 'AltroNome', password
      })).response.status).toBe(409);
      expect((await request('POST', '/api/auth/register', {
        email: 'other@example.test', nickname: 'Explorer', password
      })).response.status).toBe(409);
      for (const role of ['ADMIN', 'USER', 'SUPERADMIN']) {
        const risultato = await request('POST', '/api/auth/register', {
          email: 'invalid-role@example.test', nickname: 'InvalidRole', password, role
        });
        expect(risultato.response.status).toBe(400);
        expect(risultato.body.error.message).toBe('Campo non consentito: role.');
      }
      expect(await Utente.count()).toBe(1);
    });

    it('valida email, nickname, password e biografia prima di creare account', async () => {
      for (const nonValido of [
        { email: 'non-email' }, { nickname: '' }, { nickname: '   ' }, { nickname: 42 },
        { password: '' }, { password: 42 }, { bio: 'a'.repeat(501) },
        { role: null }, { role: 1 }, { role: '' }, { score: 100 }, { isActive: false }
      ]) {
        const risultato = await request('POST', '/api/auth/register', {
          email: 'invalid@example.test', nickname: 'Invalid', password, ...nonValido
        });
        expect(risultato.response.status).toBe(400);
      }
      expect(await Utente.count()).toBe(1);
    });

    it('rifiuta email malformate anche con molti punti o input molto lunghi', async () => {
      for (const email of [
        '', null, 123, 'non-email', '@example.test', 'nome@', 'nome@@example.test',
        'nome@.test', 'nome@example', 'nome@example.', 'nome cognome@example.test',
        'nome@exam\tple.test', 'nome@exam\nple.test', 'nome@exam\u00a0ple.test',
        `nome@${'.'.repeat(240)}`, `${'a'.repeat(32000)}@example.test`
      ]) {
        const input = { email, nickname: 'EmailNonValida', password };
        const errore = jasmine.objectContaining({ status: 400, code: 'INVALID_INPUT', message: 'Email non valida.' });
        await expectAsync(accountService.creaUtente(input)).toBeRejectedWith(errore);
        await expectAsync(accountService.accedi({ email, password }, null)).toBeRejectedWith(errore);
      }
      expect(await Utente.count()).toBe(1);
    });

    it('accetta alias, sottodomini e un indirizzo al limite di 254 caratteri', async () => {
      const emailMassima = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(56)}.test`;
      expect(emailMassima.length).toBe(254);
      for (const email of ['  Corso+24@Studenti.Example.test  ', emailMassima]) {
        const user = await accountService.creaUtente({ email, nickname: 'EmailValida', password });
        try {
          expect(user.email).toBe(email.trim().toLowerCase());
        } finally {
          await user.destroy();
        }
      }
      await expectAsync(accountService.creaUtente({ email: `a${emailMassima}`, nickname: 'EmailLunga', password })).toBeRejectedWith(jasmine.objectContaining({
        status: 400, code: 'INVALID_INPUT', message: 'Email non valida.'
      }));
      expect(await Utente.count()).toBe(1);
    });

    it('rifiuta credenziali errate e account inesistenti con lo stesso errore', async () => {
      const errata = await request('POST', '/api/auth/login', { email: esploratore.email, password: 'Sbagliata' });
      const mancante = await request('POST', '/api/auth/login', { email: 'missing@example.test', password });
      expect(errata.response.status).toBe(401);
      expect(mancante.response.status).toBe(401);
      expect(errata.body).toEqual(mancante.body);
    });

    it('crea una sessione persistente e un cookie HttpOnly', async () => {
      const risultato = await request('POST', '/api/auth/login', { email: esploratore.email, password });
      expect(risultato.response.status).toBe(200);
      const cookie = cookieFrom(risultato.response);
      const header = risultato.response.headers.get('set-cookie');
      expect(header).toMatch(/HttpOnly/i);
      expect(header).toMatch(/SameSite=Lax/i);
      expect(header).toMatch(/Path=\//i);
      expect(header).toMatch(/Max-Age=604800/i);
      const token = cookie.split('=')[1];
      const sessione = await Sessione.findOne({ rejectOnEmpty: true });
      expect(sessione.id).not.toBe(token);
      expect(sessione.id).toBe(improntaSessione(token));
      expect(sessione.userId).toBe(esploratore.id);
      expect(JSON.stringify(risultato.body).includes(token)).toBeFalse();
      const profiloCorrente = await request('GET', '/api/users/me', undefined, cookie);
      expect(profiloCorrente.body.user.id).toBe(esploratore.id);
      expect(profiloCorrente.response.headers.get('cache-control')).toBe('no-store');
    });

    it('mantiene la sessione dopo il riavvio del processo server', async () => {
      const cookie = await accedi(esploratore);
      // Un nuovo processo deve leggere lo stesso token dal database su file.
      const script = `
        const { AccountService } = require('./dist/services/AccountService');
        const { sequelize } = require('./dist/config/database');
        new AccountService().utenteCorrente(process.env.TEST_SESSION_TOKEN)
          .then(user => console.log(user.id))
          .catch(error => { console.error(error.message); process.exitCode = 1; })
          .finally(() => sequelize.close());
      `;
      const child = spawnSync(process.execPath, ['-e', script], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, TEST_SESSION_TOKEN: cookie.split('=')[1] },
        encoding: 'utf8', windowsHide: true
      });
      expect(child.status).withContext(child.stderr).toBe(0);
      expect(child.stdout.trim()).toBe(String(esploratore.id));
    });

    it('modifica soltanto nickname e biografia del proprio profilo', async () => {
      const cookie = await accedi(esploratore);
      const nickname = 'Nuovo nome! ★ ' + 'x'.repeat(110);
      const risultato = await request('PATCH', '/api/users/me', { nickname: `  ${nickname}  `, bio: '  Una biografia  ' }, cookie);
      expect(risultato.response.status).toBe(200);
      expect(risultato.body.user.bio).toBe('Una biografia');
      expect((await Utente.findByPk(esploratore.id, { rejectOnEmpty: true })).nickname).toBe(nickname);
      for (const input of [{ nickname: ' ' }, { role: 'ADMIN' }, { score: 9999 }, { id: 999 }, { email: 'new@example.test' }, {}]) {
        expect((await request('PATCH', '/api/users/me', input, cookie)).response.status).toBe(400);
      }
      expect((await Utente.findByPk(esploratore.id, { rejectOnEmpty: true })).role).toBe('USER');
    });

    it('isola i profili e applica i vincoli di unicità anche in modifica', async () => {
      const cookie = await accedi(esploratore);
      const secondo = await creaSecondoUtente();
      expect((await request('PATCH', '/api/users/me', { nickname: secondo.nickname }, cookie)).response.status).toBe(409);
      expect((await request('PATCH', `/api/users/${secondo.id}`, { nickname: 'Rubato' }, cookie)).response.status).toBe(404);
      expect((await Utente.findByPk(secondo.id, { rejectOnEmpty: true })).nickname).toBe('Secondo');
    });

    it('nega accesso senza cookie, con token falsi o cookie duplicati', async () => {
      const cookie = await accedi(esploratore);
      for (const cookieNonValido of [undefined, 'sidequest_session=falso', `sidequest_session=${'a'.repeat(64)}`, `${cookie}; ${cookie}`]) {
        expect((await request('GET', '/api/users/me', undefined, cookieNonValido)).response.status).toBe(401);
      }
    });

    it('verifica origine e header delle richieste che modificano lo stato', async () => {
      const cookie = await accedi(esploratore);
      expect((await request('PATCH', '/api/users/me', { bio: 'Attacco' }, cookie,
        { Origin: 'https://evil.example' })).response.status).toBe(403);
      expect((await request('PATCH', '/api/users/me', { bio: 'Attacco' }, cookie,
        { 'X-Requested-With': '' })).response.status).toBe(403);
      expect((await request('PATCH', '/api/users/me', { bio: 'Valida' }, cookie,
        { Origin: 'http://localhost:4200' })).response.status).toBe(200);
      expect((await request('PATCH', '/api/users/me', { bio: 'Attacco' }, cookie,
        { 'Sec-Fetch-Site': 'cross-site' })).response.status).toBe(403);
      const profilo = await request('GET', '/api/users/me', undefined, cookie);
      expect(profilo.response.status).toBe(200);
      expect(profilo.response.headers.get('access-control-allow-origin')).toBeNull();
      const preflight = await request('OPTIONS', '/auth/login', undefined, undefined, {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'X-Requested-With'
      });
      expect(preflight.response.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('sostituisce il token precedente quando si effettua un nuovo login', async () => {
      const precedente = await accedi(esploratore);
      const risultato = await request('POST', '/api/auth/login', { email: esploratore.email, password }, precedente);
      const cookie = cookieFrom(risultato.response);
      expect(cookie).not.toBe(precedente);
      expect((await request('GET', '/api/users/me', undefined, precedente)).response.status).toBe(401);
    });

    it('revoca la sessione al logout e consente di ripetere il logout', async () => {
      const cookie = await accedi(esploratore);
      expect((await request('POST', '/api/auth/logout', undefined, cookie)).response.status).toBe(204);
      expect((await request('GET', '/api/users/me', undefined, cookie)).response.status).toBe(401);
      expect((await request('POST', '/api/auth/logout', undefined, cookie)).response.status).toBe(204);
    });

    it('riconosce una sessione scaduta secondo il tempo server', async () => {
      const cookie = await accedi(esploratore);
      await Sessione.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { userId: esploratore.id } });
      expect((await request('GET', '/api/users/me', undefined, cookie)).response.status).toBe(401);
      expect(await Sessione.count({ where: { userId: esploratore.id } })).toBe(0);
    });

    it('mantiene disponibile la creazione di un amministratore da comando', async () => {
      expect(eseguiScript('creaAmministratore').status).not.toBe(0);
      const risultato = eseguiScript('creaAmministratore', {
        ADMIN_EMAIL: 'admin@example.test', ADMIN_NICKNAME: 'Amministratore', ADMIN_PASSWORD: password
      });
      expect(risultato.status).withContext(risultato.stderr).toBe(0);
      expect(risultato.stdout.includes(password)).toBeFalse();
      const amministratore = await Utente.findOne({ where: { email: 'admin@example.test' }, rejectOnEmpty: true });
      expect(amministratore.role).toBe('ADMIN');
      expect(await accedi(amministratore)).toBeTruthy();
    });

    it('riserva elenco utenti e gestione degli account agli amministratori', async () => {
      const secondo = await creaSecondoUtente();
      const cookieAdmin = await accedi(await creaAdmin());
      const cookie = await accedi(esploratore);
      expect((await request('GET', '/api/admin/users', undefined, cookie)).response.status).toBe(403);
      expect((await request('PATCH', `/api/admin/users/${secondo.id}/status`, { isActive: false }, cookie)).response.status).toBe(403);
      const risultato = await request('GET', '/api/admin/users?page=1&pageSize=2', undefined, cookieAdmin);
      expect(risultato.response.status).toBe(200);
      expect(risultato.body.users.length).toBe(2);
      expect(risultato.body.total).toBe(3);
      const completo = await request('GET', '/api/admin/users', undefined, cookieAdmin);
      expect(new Set(completo.body.users.map((user: Pick<Utente, 'role'>) => user.role))).toEqual(new Set(['USER', 'ADMIN']));
      expect(JSON.stringify(risultato.body).includes('passwordHash')).toBeFalse();
      expect((await request('GET', '/api/admin/users?pageSize=10000', undefined, cookieAdmin)).response.status).toBe(400);
      expect((await request('GET', '/api/admin/users?page=1e1', undefined, cookieAdmin)).response.status).toBe(400);
      expect((await request('GET', '/api/admin/users?page[size]=2', undefined, cookieAdmin)).response.status).toBe(400);
    });

    it('consente la registrazione utente anche con nickname e password di un carattere', async () => {
      const input = { email: 'short-credentials@example.test', nickname: 'A', password: 'x' };
      const creazione = await request('POST', '/api/auth/register', input);
      expect(creazione.response.status).toBe(201);
      expect(creazione.body.user.role).toBe('USER');
      const login = await request('POST', '/api/auth/login', { email: input.email, password: input.password });
      expect(login.response.status).toBe(200);
      expect(login.body.user.role).toBe('USER');
      await Utente.destroy({ where: { id: creazione.body.user.id } });
    });

    it('accetta in registrazione e in accesso una password lunga, con spazi e Unicode', async () => {
      const email = 'long-password@example.test';
      const passwordLunga = ` ${'à '.repeat(130)}`;
      const creazione = await request('POST', '/api/auth/register', { email, nickname: 'Nome di prova ★!', password: passwordLunga });
      expect(creazione.response.status).toBe(201);
      const login = await request('POST', '/api/auth/login', { email, password: passwordLunga });
      expect(login.response.status).toBe(200);
      expect(login.body.user.nickname).toBe('Nome di prova ★!');
      await Utente.destroy({ where: { id: creazione.body.user.id } });
    });

    it('disattiva account, revoca tutte le sessioni e richiede un nuovo login dopo la riattivazione', async () => {
      const cookieAdmin = await accedi(await creaAdmin());
      const cookie = await accedi(esploratore);
      const altroCookie = await accedi(esploratore);
      expect(await Sessione.count({ where: { userId: esploratore.id } })).toBe(2);
      expect((await request('PATCH', `/api/admin/users/${esploratore.id}/status`, { isActive: false }, cookieAdmin)).response.status).toBe(200);
      expect(await Sessione.count({ where: { userId: esploratore.id } })).toBe(0);
      expect((await request('GET', '/api/users/me', undefined, cookie)).response.status).toBe(401);
      expect((await request('GET', '/api/users/me', undefined, altroCookie)).response.status).toBe(401);
      expect((await request('POST', '/api/auth/login', { email: esploratore.email, password })).response.status).toBe(401);
      expect((await request('PATCH', `/api/admin/users/${esploratore.id}/status`, { isActive: true }, cookieAdmin)).response.status).toBe(200);
      expect((await request('GET', '/api/users/me', undefined, altroCookie)).response.status).toBe(401);
      expect((await request('POST', '/api/auth/login', { email: esploratore.email, password })).response.status).toBe(200);
    });

    it('non modifica gli amministratori e valida stato e destinatario', async () => {
      const amministratore = await creaAdmin();
      const cookieAdmin = await accedi(amministratore);
      const secondo = await creaSecondoUtente();
      expect((await request('PATCH', `/api/admin/users/${amministratore.id}/status`, { isActive: false }, cookieAdmin)).response.status).toBe(403);
      expect((await request('PATCH', '/api/admin/users/999999/status', { isActive: false }, cookieAdmin)).response.status).toBe(404);
      expect((await request('PATCH', `/api/admin/users/${secondo.id}/status`, { isActive: 'false' }, cookieAdmin)).response.status).toBe(400);
    });

    it('gestisce registrazioni duplicate e accessi concorrenti su SQLite', async () => {
      const input = { email: 'concurrent@example.test', nickname: 'Concorrente', password };
      const registrazioni = await Promise.all([
        request('POST', '/api/auth/register', input), request('POST', '/api/auth/register', input)
      ]);
      expect(registrazioni.map(risultato => risultato.response.status).sort((a, b) => a - b)).toEqual([201, 409]);
      const accessi = await Promise.all([
        request('POST', '/api/auth/login', { email: input.email, password }),
        request('POST', '/api/auth/login', { email: input.email, password })
      ]);
      expect(accessi.map(risultato => risultato.response.status)).toEqual([200, 200]);
      expect(cookieFrom(accessi[0].response)).not.toBe(cookieFrom(accessi[1].response));
    });

    it('in produzione imposta Secure e il prefisso __Host- sul cookie', async () => {
      const script = `
        const { app } = require('./dist/app');
        const { sequelize } = require('./dist/config/database');
        const server = app.listen(0, '127.0.0.1', async () => {
          try {
            const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/login', {
              method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
              body: JSON.stringify({email: 'explorer@example.test', password: process.env.TEST_ACCOUNT_PASSWORD})
            });
            const header = response.headers.get('set-cookie') || '';
            console.log(JSON.stringify({ status: response.status, secure: header.includes('; Secure'),
              httpOnly: header.includes('HttpOnly'), hostPrefix: header.startsWith('__Host-sidequest_session='),
              hsts: response.headers.get('strict-transport-security') }));
          } catch(error) { console.error(error.message); process.exitCode = 1; }
          finally { server.close(() => sequelize.close()); }
        });
      `;
      const child = spawnSync(process.execPath, ['-e', script], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, NODE_ENV: 'production', TEST_ACCOUNT_PASSWORD: password },
        encoding: 'utf8', windowsHide: true
      });
      expect(child.status).withContext(child.stderr).toBe(0);
      expect(JSON.parse(child.stdout)).toEqual({
        status: 200, secure: true, httpOnly: true, hostPrefix: true, hsts: 'max-age=31536000'
      });
    });

    it('limita i tentativi di autenticazione e restituisce Retry-After', async () => {
      for (let tentativo = 0; tentativo < 40; tentativo++) {
        const { response } = await request('POST', '/api/auth/login', {});
        expect(response.status).toBe(400);
      }
      const { response } = await request('POST', '/api/auth/login', {});
      expect(response.status).toBe(429);
      expect(Number(response.headers.get('retry-after')) > 0).toBeTrue();
    });

    it('rifiuta codifiche non supportate senza restituire un errore interno', async () => {
      const casi: Record<string, string>[] = [
        { 'Content-Type': 'application/json; charset=iso-8859-1' },
        { 'Content-Encoding': 'non-supportata' }
      ];
      for (const headers of casi) {
        const risultato = await request('POST', '/api/auth/login', {}, undefined, headers);
        expect(risultato.response.status).toBe(415);
        expect(risultato.body.error.code).toBe('UNSUPPORTED_FORMAT');
      }
    });

    it('rifiuta URL malformati e dati compressi non validi con stato 400', async () => {
      const cookieAdmin = await accedi(await creaAdmin());
      const malformato = await request('PATCH', '/api/admin/users/%ZZ/status', { isActive: false }, cookieAdmin);
      expect(malformato.response.status).toBe(400);
      const compresso = await request('POST', '/api/auth/login', {}, undefined, { 'Content-Encoding': 'gzip' });
      expect(compresso.response.status).toBe(400);
      expect(compresso.body.error.code).toBe('INVALID_REQUEST');
    });

    it('inizializza SQLite anche in produzione senza perdere gli utenti esistenti', async () => {
      const fileInizializzato = path.join(directory, 'initialized.sqlite');
      const iniziale = eseguiScript('inizializzaDatabase', { DB_STORAGE: fileInizializzato });
      expect(iniziale.status).withContext(iniziale.stderr).toBe(0);
      const esistente = new Sequelize({ dialect: 'sqlite', storage: fileInizializzato, logging: false });
      const hashEsistente = randomBytes(32).toString('hex');
      try {
        await esistente.query(`INSERT INTO users
          (id, email, passwordHash, nickname, role, isActive, score, createdAt, updatedAt) VALUES
          (1, 'existing@example.test', :hashEsistente, 'Esistente', 'USER', 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          { replacements: { hashEsistente } });
      } finally { await esistente.close(); }
      const ripetuto = eseguiScript('inizializzaDatabase', { DB_STORAGE: fileInizializzato, NODE_ENV: 'production' });
      expect(ripetuto.status).withContext(ripetuto.stderr).toBe(0);
      const verifica = new Sequelize({ dialect: 'sqlite', storage: fileInizializzato, logging: false });
      try {
        const [rows] = await verifica.query('SELECT email, passwordHash, isActive FROM users');
        expect(rows).toEqual([{ email: 'existing@example.test', passwordHash: hashEsistente, isActive: 1 }]);
      } finally { await verifica.close(); }
      expect(eseguiScript('inizializzaDatabase', { DB_STORAGE: fileInizializzato }).status).toBe(0);
    }, 15000);
  });
});
