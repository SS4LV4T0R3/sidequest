import { createHash, randomBytes } from 'node:crypto';
import { Op, Transaction } from 'sequelize';
import { sequelize } from '../config/database';
import { Sessione, Utente } from '../models';
import { PasswordService } from './PasswordService';

export const DURATA_SESSIONE_MS = 7 * 24 * 60 * 60 * 1000;
const opzioniTransazione = { type: Transaction.TYPES.IMMEDIATE };

export class ErroreAccount extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function datiNonValidi(message: string): never {
  throw new ErroreAccount(400, 'INVALID_INPUT', message);
}

function leggiOggetto(input: unknown, campiAmmessi: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) datiNonValidi('Dati della richiesta non validi.');
  const dati = input as Record<string, unknown>;
  for (const campo of Object.keys(dati)) {
    if (!campiAmmessi.includes(campo)) datiNonValidi(`Campo non consentito: ${campo}.`);
  }
  return dati;
}

function leggiEmail(valore: unknown): string {
  if (typeof valore !== 'string') datiNonValidi('Email non valida.');
  const email = valore.trim().toLowerCase();
  if (email.length > 254 || /\s/.test(email)) datiNonValidi('Email non valida.');
  const chiocciola = email.indexOf('@');
  const ultimoPunto = email.lastIndexOf('.');
  if (chiocciola < 1 || chiocciola !== email.lastIndexOf('@')) {
    datiNonValidi('Email non valida.');
  }
  if (ultimoPunto <= chiocciola + 1 || ultimoPunto === email.length - 1) {
    datiNonValidi('Email non valida.');
  }
  return email;
}

function leggiNickname(valore: unknown): string {
  if (typeof valore !== 'string') datiNonValidi('Nickname non valido.');
  const nickname = valore.trim();
  if (!nickname) datiNonValidi('Inserisci un nickname.');
  return nickname;
}

function leggiBiografia(valore: unknown): string | null {
  if (valore === null) return null;
  if (typeof valore !== 'string' || [...valore].length > 500) datiNonValidi('La biografia può contenere al massimo 500 caratteri.');
  return valore.trim() || null;
}

function leggiPassword(valore: unknown): string {
  if (typeof valore !== 'string' || !valore) datiNonValidi('Inserisci una password.');
  return valore;
}

export function improntaSessione(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function profiloUtente(utente: Utente) {
  return {
    id: utente.id, email: utente.email, nickname: utente.nickname, bio: utente.bio ?? null,
    role: utente.role, score: utente.score, isActive: utente.isActive
  };
}

export class AccountService {
  private readonly passwordService = new PasswordService();

  async creaUtente(input: unknown, role: Utente['role'] = 'USER'): Promise<Utente> {
    const dati = leggiOggetto(input, ['email', 'nickname', 'password', 'bio']);
    const email = leggiEmail(dati.email);
    const nickname = leggiNickname(dati.nickname);
    const password = leggiPassword(dati.password);
    const bio = dati.bio === undefined ? null : leggiBiografia(dati.bio);
    const passwordHash = await this.passwordService.hash(password);
    return Utente.create({ email, nickname, passwordHash, bio, role });
  }

  async accedi(input: unknown, tokenPrecedente: string | null) {
    const dati = leggiOggetto(input, ['email', 'password']);
    const email = leggiEmail(dati.email);
    const password = leggiPassword(dati.password);
    const utente = await Utente.findOne({ where: { email } });
    // Stesso costo di calcolo anche per email inesistenti.
    let valida = false;
    if (utente) {
      valida = await this.passwordService.verify(password, utente.passwordHash);
    } else {
      await this.passwordService.hash(password);
    }
    if (!utente || !valida || !utente.isActive) {
      throw new ErroreAccount(401, 'INVALID_CREDENTIALS', 'Email o password non corrette.');
    }

    // Ricontrolla l’account dentro la transazione.
    return sequelize.transaction(opzioniTransazione, async (transaction) => {
      const utenteCorrente = await Utente.findByPk(utente.id, { transaction });
      if (!utenteCorrente?.isActive) {
        throw new ErroreAccount(401, 'INVALID_CREDENTIALS', 'Email o password non corrette.');
      }
      const adesso = new Date();
      await Sessione.destroy({ where: { expiresAt: { [Op.lte]: adesso } }, transaction });
      if (tokenPrecedente) await Sessione.destroy({ where: { id: improntaSessione(tokenPrecedente) }, transaction });
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(adesso.getTime() + DURATA_SESSIONE_MS);
      await Sessione.create({ id: improntaSessione(token), userId: utente.id, expiresAt }, { transaction });
      return { user: profiloUtente(utenteCorrente), token, expiresAt };
    });
  }

  async utenteCorrente(token: string | null): Promise<Utente> {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      throw new ErroreAccount(401, 'AUTH_REQUIRED', 'Accesso richiesto o sessione scaduta.');
    }

    const sessione = await Sessione.findByPk(improntaSessione(token));
    if (sessione && sessione.expiresAt.getTime() > Date.now()) {
      const utente = await Utente.findByPk(sessione.userId);
      if (utente?.isActive) return utente;
    }

    if (sessione) await sessione.destroy();
    throw new ErroreAccount(401, 'AUTH_REQUIRED', 'Accesso richiesto o sessione scaduta.');
  }

  async esci(token: string | null): Promise<void> {
    if (token) await Sessione.destroy({ where: { id: improntaSessione(token) } });
  }

  async aggiornaProfilo(utente: Utente, input: unknown): Promise<Utente> {
    const dati = leggiOggetto(input, ['nickname', 'bio']);
    if (!Object.keys(dati).length) datiNonValidi('Indicare almeno un campo da modificare.');
    const modifiche: { nickname?: string; bio?: string | null } = {};
    if (dati.nickname !== undefined) modifiche.nickname = leggiNickname(dati.nickname);
    if (dati.bio !== undefined) modifiche.bio = leggiBiografia(dati.bio);
    return utente.update(modifiche);
  }

  async elencaUtenti(page: number, pageSize: number) {
    const offset = (page - 1) * pageSize;
    const paginaValida = Number.isSafeInteger(page) && page >= 1;
    const dimensioneValida = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 50;
    if (!paginaValida || !dimensioneValida || !Number.isSafeInteger(offset)) {
      datiNonValidi('Paginazione non valida: page positiva e pageSize tra 1 e 50.');
    }
    const { rows, count } = await Utente.findAndCountAll({
      attributes: ['id', 'email', 'nickname', 'bio', 'role', 'score', 'isActive'],
      order: [['id', 'ASC']], limit: pageSize, offset
    });
    return { users: rows.map(profiloUtente), total: count, page, pageSize };
  }

  async cambiaStato(userId: number, input: unknown): Promise<Utente> {
    const dati = leggiOggetto(input, ['isActive']);
    const isActive = dati.isActive;
    if (!Number.isSafeInteger(userId) || userId < 1 || typeof isActive !== 'boolean') {
      datiNonValidi('ID utente o stato non valido.');
    }
    // Revoca le sessioni nella stessa transazione.
    return sequelize.transaction(opzioniTransazione, async (transaction) => {
      const utente = await Utente.findByPk(userId, { transaction });
      if (!utente) throw new ErroreAccount(404, 'USER_NOT_FOUND', 'Utente non trovato.');
      if (utente.role === 'ADMIN') {
        throw new ErroreAccount(403, 'ADMIN_PROTECTED', 'Gli account amministrativi non si modificano da questa API.');
      }
      await utente.update({ isActive }, { transaction });
      if (!isActive) await Sessione.destroy({ where: { userId }, transaction });
      return utente;
    });
  }
}
