import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../config/database';

interface DatiSessione {
  id: string;
  userId: number;
  expiresAt: Date;
}

// Salva solo il digest del token.
export class Sessione extends Model<DatiSessione> implements DatiSessione {
  declare id: string;
  declare userId: number;
  declare expiresAt: Date;
}

Sessione.init({
  id: { type: DataTypes.STRING(64), primaryKey: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: false }
}, {
  sequelize,
  modelName: 'Session',
  tableName: 'sessions',
  indexes: [{ fields: ['userId'] }, { fields: ['expiresAt'] }]
});
