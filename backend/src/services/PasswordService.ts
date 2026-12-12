import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const prefissoHash = ['scrypt', options.N, options.r, options.p].join('$');
let calcoliAttivi = 0;

export class ErroreCapacitaPassword extends Error {}

async function derivaChiave(password: string, salt: Buffer): Promise<Buffer> {
  // Limite condiviso tra tutte le richieste.
  if (calcoliAttivi >= 2) throw new ErroreCapacitaPassword();
  calcoliAttivi += 1;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, options, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
  } finally {
    calcoliAttivi -= 1;
  }
}

export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const chiave = await derivaChiave(password, salt);
    return [prefissoHash, salt.toString('hex'), chiave.toString('hex')].join('$');
  }

  async verify(password: string, hashSalvato: string): Promise<boolean> {
    const parti = hashSalvato.split('$');
    if (parti.length !== 6) return false;
    if (parti.slice(0, 4).join('$') !== prefissoHash) return false;

    const salt = parti[4];
    const hash = parti[5];
    if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(hash)) return false;

    const chiave = await derivaChiave(password, Buffer.from(salt, 'hex'));
    return timingSafeEqual(chiave, Buffer.from(hash, 'hex'));
  }
}
