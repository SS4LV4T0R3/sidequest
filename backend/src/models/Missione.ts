import {
  DataTypes, Model, type Optional,
  type BelongsToGetAssociationMixin, type HasManyGetAssociationsMixin
} from 'sequelize';
import type { Utente } from './Utente';
import type { Obiettivo } from './Obiettivo';
import { sequelize } from '../config/database';

export type TipoMissione = 'ORDINARIA' | 'SEGRETA_A_TEMPO';
export type StatoMissione = 'BOZZA' | 'PUBBLICATA' | 'ARCHIVIATA';
export const campiRicerca = ['title', 'summary', 'category', 'locationName'] as const;
export type CampoRicerca = typeof campiRicerca[number];
type TestoRicerca = Record<CampoRicerca, string>;

export function normalizzaRicerca(testo: string): string {
  return testo.toLowerCase().normalize('NFC');
}

export function preparaTestoRicerca(missione: Pick<DatiMissione, CampoRicerca>): TestoRicerca {
  return {
    title: normalizzaRicerca(missione.title),
    summary: normalizzaRicerca(missione.summary),
    category: normalizzaRicerca(missione.category),
    locationName: normalizzaRicerca(missione.locationName ?? '')
  };
}

export interface DatiMissione {
  id: number;
  authorId: number;
  title: string;
  summary: string;
  category: string;
  mode: TipoMissione;
  durationMinutes?: number | null;
  latitude: number | null;
  longitude: number | null;
  locationName?: string | null;
  searchText?: TestoRicerca | null;
  participationConditions?: string | null;
  points: number;
  status: StatoMissione;
  createdAt?: Date;
  updatedAt?: Date;
}

export class Missione
  extends Model<
    DatiMissione,
    Optional<
      DatiMissione,
      'id' | 'status' | 'points' | 'latitude' | 'longitude' | 'durationMinutes' | 'locationName' | 'participationConditions'
    >
  >
  implements DatiMissione {
  declare getAuthor: BelongsToGetAssociationMixin<Utente>;
  declare getObjectives: HasManyGetAssociationsMixin<Obiettivo>;
  declare readonly author?: Utente;
  declare readonly objectives?: Obiettivo[];

  declare id: number;
  declare authorId: number;
  declare title: string;
  declare summary: string;
  declare category: string;
  declare mode: TipoMissione;
  declare durationMinutes: number | null;
  declare latitude: number | null;
  declare longitude: number | null;
  declare locationName: string | null;
  declare searchText: TestoRicerca | null;
  declare participationConditions: string | null;
  declare points: number;
  declare status: StatoMissione;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

Missione.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  authorId: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(120), allowNull: false },
  summary: { type: DataTypes.TEXT, allowNull: false },
  category: { type: DataTypes.STRING(50), allowNull: false },
  mode: { type: DataTypes.ENUM('ORDINARIA', 'SEGRETA_A_TEMPO'), allowNull: false },
  durationMinutes: { type: DataTypes.INTEGER, allowNull: true, defaultValue: null },
  latitude: { type: DataTypes.FLOAT, allowNull: true, defaultValue: null },
  longitude: { type: DataTypes.FLOAT, allowNull: true, defaultValue: null },
  locationName: { type: DataTypes.STRING(120), allowNull: true, defaultValue: null },
  searchText: { type: DataTypes.JSON, allowNull: true },
  participationConditions: { type: DataTypes.TEXT, allowNull: true, defaultValue: null },
  points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
  status: { type: DataTypes.ENUM('BOZZA', 'PUBBLICATA', 'ARCHIVIATA'), allowNull: false, defaultValue: 'BOZZA' }
}, {
  sequelize,
  modelName: 'Quest',
  tableName: 'quests',
  hooks: {
    beforeSave(missione: Missione): void {
      if (missione.isNewRecord || campiRicerca.some(campo => missione.changed(campo))) {
        missione.searchText = preparaTestoRicerca(missione);
      }
    },
    beforeBulkCreate(missioni: Missione[]): void {
      for (const missione of missioni) missione.searchText = preparaTestoRicerca(missione);
    }
  },
  validate: {
    verificaCoordinate(this: Missione): void {
      const latitude = this.latitude;
      const longitude = this.longitude;
      if (latitude == null && longitude == null) return;
      if (latitude == null || longitude == null) {
        throw new Error('Specificare sia latitudine sia longitudine.');
      }
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        throw new Error('Latitudine fuori dai limiti.');
      }
      if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new Error('Longitudine fuori dai limiti.');
      }
    }
  }
});
