import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../config/database';

export class Partecipazione extends Model {
  declare id: number;
  declare userId: number;
  declare questId: number;
  declare status: 'IN_CORSO' | 'COMPLETATA' | 'ABBANDONATA' | 'SCADUTA';
  declare acceptedAt: Date;
  declare expiresAt: Date | null;
  declare completedAt: Date | null;
  declare proofText: string | null;
  declare proofImageUrl: string | null;
}

Partecipazione.init({
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  questId: { type: DataTypes.INTEGER, allowNull: false },
  status: {
    type: DataTypes.ENUM('IN_CORSO', 'COMPLETATA', 'ABBANDONATA', 'SCADUTA'),
    defaultValue: 'IN_CORSO'
  },
  acceptedAt: { type: DataTypes.DATE, allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: true },
  completedAt: { type: DataTypes.DATE, allowNull: true },
  proofText: { type: DataTypes.TEXT, allowNull: true },
  proofImageUrl: { type: DataTypes.STRING, allowNull: true }
}, {
  sequelize,
  modelName: 'Participation',
  tableName: 'participations',
  indexes: [
    { name: 'partecipazione_unica', unique: true, fields: ['questId', 'userId'] }
  ]
});
