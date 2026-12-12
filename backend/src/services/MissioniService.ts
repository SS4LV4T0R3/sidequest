import { col, fn, literal, Op, Transaction, WhereOptions } from 'sequelize';
import { sequelize } from '../config/database';
import { Obiettivo, Partecipazione, Missione, TipoMissione, StatoMissione, Utente } from '../models';
import { normalizzaRicerca, campiRicerca, CampoRicerca } from '../models/Missione';
import { TimerMissioni } from './TimerMissioni';

const opzioniTransazione = { type: Transaction.TYPES.IMMEDIATE };
const DURATA_MASSIMA_MINUTI = 1440;
const PUNTI_MINIMI = 10;
const PUNTI_MASSIMI = 1000;
const MAX_OBIETTIVI = 20;
const DIMENSIONE_MAX_PAGINA = 50;

const CAMPI_MISSIONE = [
  'title', 'summary', 'category', 'mode', 'durationMinutes',
  'latitude', 'longitude', 'locationName', 'participationConditions', 'points', 'objectives'
];

export type DisponibilitaMissione = 'DISPONIBILE' | 'NON_DISPONIBILE';

export interface DatiObiettivo {
  title: string;
  description: string;
}

export interface FiltriPubblici {
  q?: string;
  category?: string;
  availability?: string;
  mode?: string;
  page?: number;
  pageSize?: number;
}

export interface FiltriMieMissioni {
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface VistaObiettivo {
  id: number;
  title: string;
  description: string;
  orderIndex: number;
}

interface VistaPartecipazione {
  status: Partecipazione['status'];
  acceptedAt: string;
  expiresAt: string | null;
  serverNow: string;
}

export interface VistaMissione {
  id: number;
  authorId: number;
  author: { id: number; nickname: string };
  title: string;
  summary: string;
  category: string;
  mode: TipoMissione;
  durationMinutes: number | null;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  participationConditions: string | null;
  points: number;
  status: StatoMissione;
  availability: DisponibilitaMissione | null;
  objectivesCount: number;
  objectivesHidden: boolean;
  objectives: VistaObiettivo[];
  participation?: VistaPartecipazione;
  participantsCount?: number;
  canEdit?: boolean;
  createdAt: string;
  updatedAt: string;
}

export class ErroreMissione extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function datiNonValidi(message: string): never {
  throw new ErroreMissione(400, 'INVALID_INPUT', message);
}

function leggiOggetto(input: unknown, campiAmmessi: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    datiNonValidi('Dati della richiesta non validi.');
  }
  const dati = input as Record<string, unknown>;
  for (const campo of Object.keys(dati)) {
    if (!campiAmmessi.includes(campo)) {
      datiNonValidi(`Campo non consentito: ${campo}.`);
    }
  }
  return dati;
}

function leggiTestoObbligatorio(valore: unknown, nomeCampo: string, lunghezzaMassima: number): string {
  if (typeof valore !== 'string') datiNonValidi(`${nomeCampo} obbligatorio.`);
  const testo = valore.trim();
  const lunghezza = [...testo].length;
  if (lunghezza < 1 || lunghezza > lunghezzaMassima) {
    datiNonValidi(`${nomeCampo} deve contenere da 1 a ${lunghezzaMassima} caratteri.`);
  }
  return testo;
}

function leggiTestoFacoltativo(valore: unknown, nomeCampo: string, lunghezzaMassima: number): string | null {
  if (valore === undefined || valore === null) return null;
  if (typeof valore !== 'string') datiNonValidi(`${nomeCampo} non valido.`);
  const testo = valore.trim();
  if ([...testo].length > lunghezzaMassima) {
    datiNonValidi(`${nomeCampo} può contenere al massimo ${lunghezzaMassima} caratteri.`);
  }
  return testo || null;
}

function leggiTipo(valore: unknown): TipoMissione {
  // Le vecchie pagine possono ancora inviare la modalità in inglese.
  if (valore === 'ORDINARIA' || valore === 'ORDINARY') return 'ORDINARIA';
  if (valore === 'SEGRETA_A_TEMPO' || valore === 'SECRET_TIMED') return 'SEGRETA_A_TEMPO';
  datiNonValidi('Scegli una missione ordinaria o segreta a tempo.');
}

function leggiDurata(mode: TipoMissione, valore: unknown): number | null {
  if (mode === 'ORDINARIA') {
    if (valore === undefined || valore === null) return null;
    datiNonValidi('Una missione ordinaria non può avere una durata.');
  }
  if (typeof valore !== 'number' || !Number.isSafeInteger(valore) || valore < 1 || valore > DURATA_MASSIMA_MINUTI) {
    datiNonValidi(`La durata di una missione segreta a tempo deve essere un intero tra 1 e ${DURATA_MASSIMA_MINUTI} minuti.`);
  }
  return valore;
}

function leggiCoordinata(valore: unknown, nomeCampo: string, min: number, max: number): number | null {
  if (valore === undefined || valore === null) return null;
  if (typeof valore !== 'number' || !Number.isFinite(valore) || valore < min || valore > max) {
    datiNonValidi(`${nomeCampo} deve essere un numero compreso tra ${min} e ${max}.`);
  }
  return valore;
}

function leggiCoordinate(latitudine: unknown, longitudine: unknown): { latitude: number | null; longitude: number | null } {
  const latitude = leggiCoordinata(latitudine, 'Latitudine', -90, 90);
  const longitude = leggiCoordinata(longitudine, 'Longitudine', -180, 180);
  if ((latitude === null && longitude !== null) || (latitude !== null && longitude === null)) {
    datiNonValidi('Latitudine e longitudine devono essere indicate entrambe o entrambe assenti.');
  }
  return { latitude, longitude };
}

function leggiPunti(valore: unknown): number {
  if (valore === undefined) return 100;
  if (typeof valore !== 'number' || !Number.isSafeInteger(valore) || valore < PUNTI_MINIMI || valore > PUNTI_MASSIMI) {
    datiNonValidi(`Il punteggio deve essere un intero tra ${PUNTI_MINIMI} e ${PUNTI_MASSIMI}.`);
  }
  return valore;
}

function leggiObiettivi(valore: unknown): DatiObiettivo[] {
  if (!Array.isArray(valore)) datiNonValidi('Gli obiettivi devono essere un elenco.');
  if (valore.length > MAX_OBIETTIVI) datiNonValidi(`Una missione può avere al massimo ${MAX_OBIETTIVI} obiettivi.`);
  const obiettivi: DatiObiettivo[] = [];
  for (const elemento of valore) {
    const dati = leggiOggetto(elemento, ['title', 'description']);
    const numero = obiettivi.length + 1;
    obiettivi.push({
      title: leggiTestoObbligatorio(dati.title, `Titolo obiettivo ${numero}`, 120),
      description: leggiTestoObbligatorio(dati.description, `Descrizione obiettivo ${numero}`, 1000)
    });
  }
  return obiettivi;
}

function leggiIdMissione(questId: number): number {
  if (!Number.isSafeInteger(questId) || questId < 1) {
    datiNonValidi('Identificativo missione non valido.');
  }
  return questId;
}

function leggiPaginazione(page: number, pageSize: number): { page: number; pageSize: number } {
  const paginaValida = Number.isSafeInteger(page) && page >= 1;
  const dimensioneValida = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= DIMENSIONE_MAX_PAGINA;
  const offset = (page - 1) * pageSize;
  if (!paginaValida || !dimensioneValida || !Number.isSafeInteger(offset)) {
    datiNonValidi(`Paginazione non valida: page positiva e pageSize tra 1 e ${DIMENSIONE_MAX_PAGINA}.`);
  }
  return { page, pageSize };
}

function disponibilitaMissione(status: StatoMissione): DisponibilitaMissione | null {
  if (status === 'PUBBLICATA') return 'DISPONIBILE';
  if (status === 'ARCHIVIATA') return 'NON_DISPONIBILE';
  return null;
}

interface AccessoMissione {
  perAutore?: boolean;
  numeroPartecipanti?: number;
  partecipazione?: VistaPartecipazione;
}

function preparaMissione(
  missione: Missione,
  autore: Utente,
  obiettivi: Obiettivo[],
  accesso: AccessoMissione = {}
): VistaMissione {
  const segreta = missione.mode === 'SEGRETA_A_TEMPO';
  const inCorso = accesso.partecipazione?.status === 'IN_CORSO';
  const nascondiObiettivi = segreta && !accesso.perAutore && !inCorso;
  const visibili: VistaObiettivo[] = [];

  if (!nascondiObiettivi) {
    for (const obiettivo of obiettivi) {
      const { id, title, description, orderIndex } = obiettivo;
      visibili.push({ id, title, description, orderIndex });
    }
  }

  const vista: VistaMissione = {
    id: missione.id,
    authorId: missione.authorId,
    author: { id: autore.id, nickname: autore.nickname },
    title: missione.title,
    summary: missione.summary,
    category: missione.category,
    mode: missione.mode,
    durationMinutes: missione.durationMinutes ?? null,
    latitude: missione.latitude ?? null,
    longitude: missione.longitude ?? null,
    locationName: missione.locationName ?? null,
    participationConditions: missione.participationConditions ?? null,
    points: missione.points,
    status: missione.status,
    availability: disponibilitaMissione(missione.status),
    objectivesCount: obiettivi.length,
    objectivesHidden: nascondiObiettivi,
    objectives: visibili,
    createdAt: missione.createdAt.toISOString(),
    updatedAt: missione.updatedAt.toISOString()
  };

  if (accesso.perAutore && accesso.numeroPartecipanti !== undefined) {
    vista.participantsCount = accesso.numeroPartecipanti;
    vista.canEdit = missione.status !== 'ARCHIVIATA' && accesso.numeroPartecipanti === 0;
  }
  if (accesso.partecipazione) vista.participation = accesso.partecipazione;
  return vista;
}

function leggiFiltroDisponibilita(filtro = 'DISPONIBILE'): StatoMissione[] {
  switch (filtro.toUpperCase()) {
    case 'AVAILABLE':
    case 'DISPONIBILE':
      return ['PUBBLICATA'];
    case 'UNAVAILABLE':
    case 'NON_DISPONIBILE':
      return ['ARCHIVIATA'];
    case 'ALL':
    case 'TUTTE':
      return ['PUBBLICATA', 'ARCHIVIATA'];
    default:
      datiNonValidi('Filtro disponibilità non valido.');
  }
}

function leggiFiltroTipo(filtro?: string): TipoMissione | null {
  const tipo = filtro?.toUpperCase();
  if (!tipo || tipo === 'TUTTE' || tipo === 'ALL') return null;
  return leggiTipo(tipo);
}

function leggiFiltroStato(filtro?: string): StatoMissione | null {
  const stato = filtro?.toUpperCase();
  if (!stato || stato === 'TUTTE' || stato === 'ALL') return null;
  if (stato === 'BOZZA' || stato === 'DRAFT') return 'BOZZA';
  if (stato === 'PUBBLICATA' || stato === 'PUBLISHED') return 'PUBBLICATA';
  if (stato === 'ARCHIVIATA' || stato === 'ARCHIVED') return 'ARCHIVIATA';
  datiNonValidi('Filtro stato non valido.');
}

function campoRicerca(campo: CampoRicerca) {
  return fn('json_extract', col('Quest.searchText'), literal(`'$.${campo}'`));
}

function cercaParole(testoOriginale?: string): WhereOptions | null {
  if (testoOriginale === undefined) return null;
  const parole = testoOriginale.trim();
  if ([...parole].length > 100) datiNonValidi('Testo di ricerca troppo lungo (massimo 100 caratteri).');
  if (!parole) return null;
  const testo = normalizzaRicerca(parole);
  // INSTR cerca la stringa letterale, inclusi eventuali caratteri jolly di LIKE.
  return {
    [Op.or]: campiRicerca.map(campo =>
      sequelize.where(fn('INSTR', campoRicerca(campo), testo), { [Op.gt]: 0 })
    )
  };
}

function cercaCategoria(testoOriginale?: string): WhereOptions | null {
  if (testoOriginale === undefined) return null;
  const category = testoOriginale.trim();
  if ([...category].length > 50) datiNonValidi('Filtro categoria troppo lungo.');
  if (!category) return null;
  return sequelize.where(campoRicerca('category'), normalizzaRicerca(category));
}

function preparaFiltriPubblici(filtri: FiltriPubblici): WhereOptions {
  const condizioni: WhereOptions[] = [{ status: { [Op.in]: leggiFiltroDisponibilita(filtri.availability) } }];
  const mode = leggiFiltroTipo(filtri.mode);
  if (mode) condizioni.push({ mode });
  const perCategoria = cercaCategoria(filtri.category);
  if (perCategoria) condizioni.push(perCategoria);
  const perParole = cercaParole(filtri.q);
  if (perParole) condizioni.push(perParole);
  return { [Op.and]: condizioni };
}

export class MissioniService {
  private readonly timer = new TimerMissioni();

  private salvaObiettivi(questId: number, obiettivi: DatiObiettivo[], transaction: Transaction) {
    const righe = obiettivi.map((obiettivo, indice) => ({
      questId,
      title: obiettivo.title,
      description: obiettivo.description,
      orderIndex: indice + 1
    }));
    return Obiettivo.bulkCreate(righe, { transaction });
  }

  private elencaObiettivi(questId: number, transaction?: Transaction) {
    return Obiettivo.findAll({
      where: { questId },
      order: [['orderIndex', 'ASC'], ['id', 'ASC']],
      transaction
    });
  }

  async creaMissione(autore: Utente, input: unknown): Promise<VistaMissione> {
    const dati = leggiOggetto(input, CAMPI_MISSIONE);
    const tipo = leggiTipo(dati.mode);
    const coordinate = leggiCoordinate(dati.latitude, dati.longitude);
    const obiettivi = dati.objectives === undefined ? [] : leggiObiettivi(dati.objectives);
    const bozza = {
      authorId: autore.id,
      title: leggiTestoObbligatorio(dati.title, 'Titolo', 120),
      summary: leggiTestoObbligatorio(dati.summary, 'Presentazione', 2000),
      category: leggiTestoObbligatorio(dati.category, 'Categoria', 50),
      mode: tipo,
      durationMinutes: leggiDurata(tipo, dati.durationMinutes),
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      locationName: leggiTestoFacoltativo(dati.locationName, 'Luogo', 120),
      participationConditions: leggiTestoFacoltativo(dati.participationConditions, 'Condizioni di partecipazione', 500),
      points: leggiPunti(dati.points)
    };

    return sequelize.transaction(opzioniTransazione, async transaction => {
      const missione = await Missione.create(bozza, { transaction });
      const salvati = await this.salvaObiettivi(missione.id, obiettivi, transaction);
      return preparaMissione(missione, autore, salvati, { perAutore: true, numeroPartecipanti: 0 });
    });
  }

  async elencaMissioniPubbliche(filtri: FiltriPubblici = {}) {
    const { page, pageSize } = leggiPaginazione(filtri.page ?? 1, filtri.pageSize ?? 10);
    const where = preparaFiltriPubblici(filtri);

    const { rows, count } = await Missione.findAndCountAll({
      where,
      include: [{ model: Utente, as: 'author', attributes: ['id', 'nickname'], required: true }],
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });

    const idMissioni = rows.map(missione => missione.id);
    const obiettiviPerMissione = await this.caricaObiettivi(idMissioni);
    const categorie = await Missione.findAll({
      attributes: ['category'],
      where: { status: { [Op.in]: ['PUBBLICATA', 'ARCHIVIATA'] } },
      group: ['category'],
      order: [['category', 'ASC']]
    });

    return {
      quests: rows.map((missione) => {
        const autore = missione.get('author') as Utente;
        const obiettivi = obiettiviPerMissione.get(missione.id) ?? [];
        return preparaMissione(missione, autore, obiettivi);
      }),
      total: count,
      page,
      pageSize,
      categories: categorie.map(missione => missione.category)
    };
  }

  async elencaMieMissioni(autore: Utente, filtri: FiltriMieMissioni = {}) {
    const { page, pageSize } = leggiPaginazione(filtri.page ?? 1, filtri.pageSize ?? 20);
    const stato = leggiFiltroStato(filtri.status);
    const where = stato ? { authorId: autore.id, status: stato } : { authorId: autore.id };

    const { rows, count } = await Missione.findAndCountAll({
      where,
      order: [['updatedAt', 'DESC'], ['id', 'DESC']],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });

    const idMissioni = rows.map(missione => missione.id);
    const [obiettiviPerMissione, partecipantiPerMissione] = await Promise.all([
      this.caricaObiettivi(idMissioni),
      this.contaPartecipanti(idMissioni)
    ]);

    return {
      quests: rows.map(missione => {
        const obiettivi = obiettiviPerMissione.get(missione.id) ?? [];
        const numeroPartecipanti = partecipantiPerMissione.get(missione.id) ?? 0;
        return preparaMissione(missione, autore, obiettivi, { perAutore: true, numeroPartecipanti });
      }),
      total: count,
      page,
      pageSize
    };
  }

  async trovaMissione(questId: number, utente?: Utente): Promise<VistaMissione> {
    const id = leggiIdMissione(questId);
    const missione = await Missione.findByPk(id, {
      include: [{ model: Utente, as: 'author', attributes: ['id', 'nickname'], required: true }]
    });
    if (!missione) {
      throw new ErroreMissione(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
    }

    const perAutore = utente?.id === missione.authorId;
    if (missione.status === 'BOZZA' && !perAutore) {
      throw new ErroreMissione(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
    }

    const obiettivi = await this.elencaObiettivi(id);
    const autore = missione.get('author') as Utente;
    const accesso: AccessoMissione = { perAutore };

    if (perAutore) {
      accesso.numeroPartecipanti = await Partecipazione.count({ where: { questId: id } });
    } else if (utente) {
      const partecipazione = await this.trovaPartecipazione(id, utente.id);
      if (partecipazione) {
        accesso.partecipazione = await this.leggiPartecipazione(missione.mode, partecipazione);
      }
    }

    return preparaMissione(missione, autore, obiettivi, accesso);
  }

  async accettaMissione(utente: Utente, questId: number, input: unknown = {}): Promise<VistaMissione> {
    const id = leggiIdMissione(questId);
    leggiOggetto(input, []);

    await sequelize.transaction(opzioniTransazione, async (transaction) => {
      const missione = await Missione.findByPk(id, { transaction });
      if (!missione || (missione.status === 'BOZZA' && missione.authorId !== utente.id)) {
        throw new ErroreMissione(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
      }
      if (missione.authorId === utente.id) {
        throw new ErroreMissione(403, 'FORBIDDEN', 'Non puoi accettare una missione che hai creato.');
      }
      // Una seconda richiesta conserva la scadenza originale.
      const partecipazione = await this.trovaPartecipazione(id, utente.id, transaction);
      if (partecipazione) return;
      if (missione.status !== 'PUBBLICATA') {
        throw new ErroreMissione(409, 'QUEST_UNAVAILABLE', 'Questa missione non è disponibile.');
      }

      const acceptedAt = new Date();
      const expiresAt = this.timer.calcolaScadenza(missione.mode, acceptedAt, missione.durationMinutes ?? undefined);
      await Partecipazione.create({ questId: id, userId: utente.id, status: 'IN_CORSO', acceptedAt, expiresAt }, { transaction });
    });

    return this.trovaMissione(id, utente);
  }

  async aggiornaMissione(autore: Utente, questId: number, input: unknown): Promise<VistaMissione> {
    const id = leggiIdMissione(questId);
    const dati = leggiOggetto(input, CAMPI_MISSIONE);
    if (!Object.keys(dati).length) {
      datiNonValidi('Indicare almeno un campo da modificare.');
    }
    const nuoviObiettivi = dati.objectives === undefined ? undefined : leggiObiettivi(dati.objectives);

    return sequelize.transaction(opzioniTransazione, async transaction => {
      const missione = await this.cercaMissioneDellAutore(id, autore.id, transaction);
      if (missione.status === 'ARCHIVIATA') {
        throw new ErroreMissione(409, 'QUEST_ARCHIVED', 'Una missione archiviata non può essere modificata.');
      }

      const numeroPartecipanti = await Partecipazione.count({ where: { questId: missione.id }, transaction });
      if (numeroPartecipanti > 0) {
        throw new ErroreMissione(
          409,
          'QUEST_HAS_PARTICIPANTS',
          'La missione non può essere modificata perché ha già partecipanti.'
        );
      }

      if (missione.status === 'PUBBLICATA' && nuoviObiettivi?.length === 0) {
        datiNonValidi('Una missione pubblicata deve contenere almeno un obiettivo.');
      }

      const modifiche = this.preparaModifiche(missione, dati);
      await missione.update(modifiche, { transaction });

      let obiettivi: Obiettivo[];
      if (nuoviObiettivi === undefined) {
        obiettivi = await this.elencaObiettivi(id, transaction);
      } else {
        await Obiettivo.destroy({ where: { questId: id }, transaction });
        obiettivi = await this.salvaObiettivi(id, nuoviObiettivi, transaction);
      }

      return preparaMissione(missione, autore, obiettivi, { perAutore: true, numeroPartecipanti: 0 });
    });
  }

  async pubblicaMissione(autore: Utente, questId: number): Promise<VistaMissione> {
    const id = leggiIdMissione(questId);

    return sequelize.transaction(opzioniTransazione, async transaction => {
      const missione = await this.cercaMissioneDellAutore(id, autore.id, transaction);
      if (missione.status !== 'BOZZA') {
        throw new ErroreMissione(409, 'INVALID_QUEST_STATE', 'Solo una bozza può essere pubblicata.');
      }

      leggiTestoObbligatorio(missione.title, 'Titolo', 120);
      leggiTestoObbligatorio(missione.summary, 'Presentazione', 2000);
      leggiTestoObbligatorio(missione.category, 'Categoria', 50);
      leggiTipo(missione.mode);
      leggiDurata(missione.mode, missione.durationMinutes);
      leggiCoordinate(missione.latitude, missione.longitude);

      const obiettivi = await this.elencaObiettivi(id, transaction);
      if (obiettivi.length === 0) {
        throw new ErroreMissione(400, 'INCOMPLETE_QUEST', 'Per pubblicare la missione aggiungi almeno un obiettivo.');
      }

      await missione.update({ status: 'PUBBLICATA' }, { transaction });
      const numeroPartecipanti = await Partecipazione.count({ where: { questId: id }, transaction });
      return preparaMissione(missione, autore, obiettivi, { perAutore: true, numeroPartecipanti });
    });
  }

  async archiviaMissione(autore: Utente, questId: number): Promise<VistaMissione> {
    const id = leggiIdMissione(questId);

    return sequelize.transaction(opzioniTransazione, async transaction => {
      const missione = await this.cercaMissioneDellAutore(id, autore.id, transaction);
      if (missione.status !== 'PUBBLICATA') {
        throw new ErroreMissione(409, 'INVALID_QUEST_STATE', 'Solo una missione pubblicata può essere archiviata.');
      }

      await missione.update({ status: 'ARCHIVIATA' }, { transaction });
      const obiettivi = await this.elencaObiettivi(id, transaction);
      const numeroPartecipanti = await Partecipazione.count({ where: { questId: id }, transaction });
      return preparaMissione(missione, autore, obiettivi, { perAutore: true, numeroPartecipanti });
    });
  }

  private async cercaMissioneDellAutore(questId: number, authorId: number, transaction: Transaction): Promise<Missione> {
    const missione = await Missione.findByPk(questId, { transaction });
    if (!missione) {
      throw new ErroreMissione(404, 'QUEST_NOT_FOUND', 'Missione non trovata.');
    }
    if (missione.authorId !== authorId) {
      throw new ErroreMissione(403, 'FORBIDDEN', 'Solo l’autore può gestire questa missione.');
    }
    return missione;
  }

  private trovaPartecipazione(questId: number, userId: number, transaction?: Transaction): Promise<Partecipazione | null> {
    return Partecipazione.findOne({ where: { questId, userId }, order: [['id', 'ASC']], transaction });
  }

  private async leggiPartecipazione(tipo: TipoMissione, partecipazione: Partecipazione): Promise<VistaPartecipazione> {
    const adesso = new Date();
    const aTempo = tipo === 'SEGRETA_A_TEMPO';
    const scadenza = aTempo ? partecipazione.expiresAt : null;
    let stato = partecipazione.status;

    if (aTempo && stato === 'IN_CORSO') {
      const scaduta = !scadenza || this.timer.calcolaTempoRimasto(scadenza, adesso).scaduta;
      if (scaduta) {
        await Partecipazione.update(
          { status: 'SCADUTA' },
          { where: { id: partecipazione.id, status: 'IN_CORSO' } }
        );
        stato = 'SCADUTA';
      }
    }

    return {
      status: stato,
      acceptedAt: partecipazione.acceptedAt.toISOString(),
      expiresAt: scadenza?.toISOString() ?? null,
      serverNow: adesso.toISOString()
    };
  }

  private preparaModifiche(missione: Missione, dati: Record<string, unknown>): Partial<Missione> {
    const modifiche: Partial<Missione> = {};
    if (dati.title !== undefined) modifiche.title = leggiTestoObbligatorio(dati.title, 'Titolo', 120);
    if (dati.summary !== undefined) modifiche.summary = leggiTestoObbligatorio(dati.summary, 'Presentazione', 2000);
    if (dati.category !== undefined) modifiche.category = leggiTestoObbligatorio(dati.category, 'Categoria', 50);
    if (dati.locationName !== undefined) modifiche.locationName = leggiTestoFacoltativo(dati.locationName, 'Luogo', 120);
    if (dati.participationConditions !== undefined) {
      modifiche.participationConditions = leggiTestoFacoltativo(
        dati.participationConditions,
        'Condizioni di partecipazione',
        500
      );
    }
    if (dati.points !== undefined) modifiche.points = leggiPunti(dati.points);
    this.aggiornaTipo(missione, dati, modifiche);
    this.aggiornaCoordinate(missione, dati, modifiche);
    return modifiche;
  }

  private aggiornaTipo(missione: Missione, dati: Record<string, unknown>, modifiche: Partial<Missione>): void {
    const nuovoTipo = dati.mode === undefined ? missione.mode : leggiTipo(dati.mode);
    if (dati.mode !== undefined) modifiche.mode = nuovoTipo;
    if (dati.mode === undefined && dati.durationMinutes === undefined) return;
    let durata: unknown = missione.durationMinutes;
    if (dati.durationMinutes !== undefined) {
      durata = dati.durationMinutes;
    } else if (nuovoTipo === 'ORDINARIA') {
      durata = null;
    }
    modifiche.durationMinutes = leggiDurata(nuovoTipo, durata);
  }

  private aggiornaCoordinate(missione: Missione, dati: Record<string, unknown>, modifiche: Partial<Missione>): void {
    if (dati.latitude === undefined && dati.longitude === undefined) return;
    const latitudine = dati.latitude === undefined ? missione.latitude : dati.latitude;
    const longitudine = dati.longitude === undefined ? missione.longitude : dati.longitude;
    const coordinate = leggiCoordinate(latitudine, longitudine);
    modifiche.latitude = coordinate.latitude;
    modifiche.longitude = coordinate.longitude;
  }

  private async caricaObiettivi(idMissioni: number[]): Promise<Map<number, Obiettivo[]>> {
    const perMissione = new Map<number, Obiettivo[]>();
    if (!idMissioni.length) return perMissione;
    const obiettivi = await Obiettivo.findAll({
      where: { questId: { [Op.in]: idMissioni } },
      order: [['orderIndex', 'ASC'], ['id', 'ASC']]
    });
    for (const obiettivo of obiettivi) {
      const elenco = perMissione.get(obiettivo.questId) ?? [];
      elenco.push(obiettivo);
      perMissione.set(obiettivo.questId, elenco);
    }
    return perMissione;
  }

  private async contaPartecipanti(idMissioni: number[]): Promise<Map<number, number>> {
    const perMissione = new Map<number, number>();
    if (!idMissioni.length) return perMissione;
    const conteggi = await Partecipazione.findAll({
      attributes: ['questId', [fn('COUNT', col('id')), 'count']],
      where: { questId: { [Op.in]: idMissioni } },
      group: ['questId']
    });
    for (const riga of conteggi) {
      perMissione.set(riga.questId, Number(riga.get('count')));
    }
    return perMissione;
  }
}
