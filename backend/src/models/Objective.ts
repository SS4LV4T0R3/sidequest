import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../config/database';

export interface ObjectiveAttributes {
  id: number;
  questId: number;
  title: string;
  description: string;
  orderIndex: number;
}

export class Objective
  extends Model<ObjectiveAttributes, Optional<ObjectiveAttributes, 'id' | 'orderIndex'>>
  implements ObjectiveAttributes {
  declare id: number;
  declare questId: number;
  declare title: string;
  declare description: string;
  declare orderIndex: number;
}

Objective.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  questId: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(120), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false },
  orderIndex: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 }
}, { sequelize, tableName: 'objectives' });
