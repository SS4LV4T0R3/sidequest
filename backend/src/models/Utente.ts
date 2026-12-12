import { DataTypes, Model, type Optional, type HasManyGetAssociationsMixin } from 'sequelize';
import type { Missione } from './Missione';
import { sequelize } from '../config/database';

export interface DatiUtente {
  id: number;
  email: string;
  passwordHash: string;
  nickname: string;
  bio?: string | null;
  role: 'USER' | 'ADMIN';
  isActive: boolean;
  score: number;
}

export class Utente extends Model<DatiUtente, Optional<DatiUtente, 'id' | 'role' | 'score' | 'isActive'>> implements DatiUtente {
  declare getCreatedQuests: HasManyGetAssociationsMixin<Missione>;

  declare id: number;
  declare email: string;
  declare passwordHash: string;
  declare nickname: string;
  declare bio?: string | null;
  declare role: 'USER' | 'ADMIN';
  declare isActive: boolean;
  declare score: number;
}

Utente.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  email: { type: DataTypes.STRING, allowNull: false, unique: true, validate: { isEmail: true } },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  nickname: { type: DataTypes.TEXT, allowNull: false, unique: true },
  bio: { type: DataTypes.TEXT, allowNull: true },
  role: { type: DataTypes.ENUM('USER', 'ADMIN'), defaultValue: 'USER' },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  score: { type: DataTypes.INTEGER, defaultValue: 0 }
}, { sequelize, modelName: 'User', tableName: 'users' });
