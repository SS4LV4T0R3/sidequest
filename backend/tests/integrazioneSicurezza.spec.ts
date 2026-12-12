import crypto from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { preparaTest, invia, cookieFrom } from './ambiente';
import { PasswordService } from '../src/services/PasswordService';
import { AccountService } from '../src/services/AccountService';

const credenziali = { email: 'security@example.test', password: 'Una passphrase per i controlli' };

function request(method: string, route: string, body?: BodyInit, headers: Record<string, string> = {}) {
  return invia(method, route, body, { 'Content-Type': 'application/json', ...headers });
}

describe('Sicurezza', () => {
  beforeEach(async () => {
    await preparaTest();
    await new AccountService().creaUtente({ ...credenziali, nickname: 'Sicurezza' });
  });

  it('applica gli header di sicurezza anche alle risposte di errore', async () => {
    const response = await request('GET', '/api/inesistente');
    expect(response.status).toBe(404);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    const policy = response.headers.get('content-security-policy') ?? '';
    expect(policy.includes("frame-ancestors 'none'")).toBeTrue();
    expect(policy.includes("object-src 'none'")).toBeTrue();
    expect(policy.includes("script-src 'self'")).toBeTrue();
    expect(response.headers.get('x-powered-by')).toBeNull();
    expect(response.headers.get('strict-transport-security')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    await response.arrayBuffer();
  });

  it('rifiuta payload oltre 32 KB anche quando sono compressi', async () => {
    const body = JSON.stringify({ ...credenziali, password: 'a'.repeat(33000) });
    for (const compresso of [false, true]) {
      const response = await request('POST', '/api/auth/login', compresso ? gzipSync(body) : body,
        compresso ? { 'Content-Encoding': 'gzip' } : {});
      expect(response.status).toBe(413);
      expect((await response.json()).error.code).toBe('BODY_TOO_LARGE');
    }
  });

  it('rifiuta richieste da altri siti e tentativi di modificare il ruolo dal profilo', async () => {
    const esterno = await request('POST', '/api/auth/login', JSON.stringify(credenziali), { Origin: 'https://altro-sito.test' });
    expect(esterno.status).toBe(403);
    expect((await esterno.json()).error.code).toBe('INVALID_ORIGIN');
    const login = await request('POST', '/api/auth/login', JSON.stringify(credenziali));
    expect(login.status).toBe(200);
    const Cookie = cookieFrom(login);
    await login.arrayBuffer();
    const profilo = await request('PATCH', '/api/users/me', '{"role":"ADMIN","score":99999}', { Cookie });
    expect(profilo.status).toBe(400);
    expect((await profilo.json()).error.code).toBe('INVALID_INPUT');
    const negato = await request('GET', '/api/admin/users?role=ADMIN', undefined, { Cookie, 'X-HTTP-Method-Override': 'GET' });
    expect(negato.status).toBe(403);
    expect((await negato.json()).error.code).toBe('FORBIDDEN');
  });

  it('limita i calcoli delle password tra istanze diverse e torna disponibile dopo il sovraccarico', async () => {
    const sostituto = spyOn(crypto, 'scrypt');
    const primo = new PasswordService().hash(credenziali.password);
    const secondo = new PasswordService().hash(credenziali.password);
    try {
      const response = await request('POST', '/api/auth/login', JSON.stringify(credenziali));
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('1');
      expect((await response.json()).error.code).toBe('SERVER_BUSY');
    } finally {
      sostituto.and.callThrough();
      // Completa le due chiamate a scrypt rimaste in attesa.
      for (const args of sostituto.calls.allArgs()) {
        const callback = args[4];
        callback(null, Buffer.alloc(64));
      }
      await Promise.all([primo, secondo]);
    }
    const ripristinato = await request('POST', '/api/auth/login', JSON.stringify(credenziali));
    expect(ripristinato.status).toBe(200);
    await ripristinato.arrayBuffer();
  });

  it('limita anche le altre API e rifiuta il traffico in eccesso prima di leggere il JSON', async () => {
    for (let tentativo = 0; tentativo < 300; tentativo += 1) {
      const response = await request('GET', '/api/inesistente');
      expect(response.status).toBe(404);
      await response.arrayBuffer();
    }
    const response = await request('GET', '/api/inesistente');
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('retry-after')) > 0).toBeTrue();
    expect((await response.json()).error.code).toBe('TOO_MANY_ATTEMPTS');
    const malformato = await request('POST', '/api/auth/login', 'json non valido');
    expect(malformato.status).toBe(429);
    await malformato.arrayBuffer();
  });
});
