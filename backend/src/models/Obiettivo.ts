import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export interface AttributiObiettivo {
  id: number;
  questId: number;
  title: string;
  description: string;
  orderIndex: number;
}

export class Obiettivo
  extends Model<AttributiObiettivo, Optional<AttributiObiettivo, 'id' | 'orderIndex'>>
  implements AttributiObiettivo {
  declare id: number;
  declare questId: number;
  declare title: string;
  declare description: string;
  declare orderIndex: number;
}

Obiettivo.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  questId: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(120), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false },
  orderIndex: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 }
}, { sequelize, modelName: 'Objective', tableName: 'objectives' });
