import { PasswordService } from '../src/services/PasswordService';

describe('PasswordService', () => {
  const passwordService = new PasswordService();
  const password = 'Una password di prova lunga';

  it('salva un hash diverso dalla password e verifica quella corretta', async () => {
    const hash = await passwordService.hash(password);
    expect(hash).not.toBe(password);
    expect(hash.split('$').slice(0, 4)).toEqual(['scrypt', '32768', '8', '3']);
    expect(await passwordService.verify(password, hash)).toBeTrue();
    expect(await passwordService.verify('Una password sbagliata', hash)).toBeFalse();
  });

  it('usa un sale diverso per la stessa password', async () => {
    const primo = await passwordService.hash(password);
    const secondo = await passwordService.hash(password);
    expect(primo).not.toBe(secondo);
    expect(await passwordService.verify(password, secondo)).toBeTrue();
  });

  it('non taglia la password a 72 byte', async () => {
    const passwordLunga = 'a'.repeat(80);
    const hash = await passwordService.hash(passwordLunga);
    expect(await passwordService.verify(passwordLunga, hash)).toBeTrue();
    expect(await passwordService.verify('a'.repeat(79) + 'b', hash)).toBeFalse();
  });

  it('preserva spazi e caratteri Unicode nella password', async () => {
    const unicode = '  Una passphrase con accènti 🌍  ';
    const hash = await passwordService.hash(unicode);
    expect(await passwordService.verify(unicode, hash)).toBeTrue();
    expect(await passwordService.verify(unicode.trim(), hash)).toBeFalse();
  });

  for (const hash of ['', 'password', 'scrypt$32768$8$3$no$no', 'scrypt$999999999$8$3$no$no']) {
    it(`rifiuta un hash non valido: ${hash || '(vuoto)'}`, async () => {
      expect(await passwordService.verify(password, hash)).toBeFalse();
    });
  }
});
