import { directory, database } from './configurazione';
import { rm } from 'node:fs/promises';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../src/app';
import { config } from '../src/config/environment';
import { sequelize } from '../src/config/database';
import { preparaSchema } from '../src/config/schema';
import { Utente, Sessione, Missione, Partecipazione, Obiettivo, Notifica } from '../src/models';

let server: Server;
let base: string;
let numeroTest = 0;

beforeAll(async () => {
  if (config.databaseStorage !== database) throw new Error('Database di prova non configurato');
  await preparaSchema();
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  await sequelize.close();
  await rm(directory, { recursive: true, force: true });
});

async function preparaTest() {
  // Ogni test ha un IP diverso per isolare i contatori delle richieste.
  spyOnProperty(app.request, 'ip', 'get').and.returnValue(`192.0.2.${++numeroTest}`);
  await Notifica.destroy({ where: {} });
  await Partecipazione.destroy({ where: {} });
  await Obiettivo.destroy({ where: {} });
  await Missione.destroy({ where: {} });
  await Sessione.destroy({ where: {} });
  await Utente.destroy({ where: {} });
}

function invia(method: string, route: string, body?: BodyInit, headers: Record<string, string> = {}) {
  return fetch(base + route, {
    method, body, headers: { 'X-Requested-With': 'XMLHttpRequest', ...headers }
  });
}

async function request(method: string, route: string, body?: unknown, cookie?: string, extraHeaders: Record<string, string> = {}) {
  const headers = { ...extraHeaders };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const response = await invia(method, route, JSON.stringify(body), headers);
  const text = await response.text();
  return { response, body: text ? JSON.parse(text) : null };
}

function cookieFrom(response: Response) {
  const cookie = response.headers.get('set-cookie');
  if (!cookie) throw new Error('Cookie di sessione mancante');
  return cookie.split(';')[0];
}

export { directory, preparaTest, invia, request, cookieFrom };
