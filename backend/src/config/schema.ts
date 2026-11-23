import { DataTypes } from 'sequelize';
import { sequelize } from './database';
import '../models';

// Inizializza le tabelle mancanti e applica solo aggiunte compatibili con lo schema R01 esistente.
export async function ensureDatabaseSchema(): Promise<void> {
  await sequelize.sync();
  const queryInterface = sequelize.getQueryInterface();
  const questColumns = await queryInterface.describeTable('quests');

  if (!('summary' in questColumns)) {
    throw new Error(
      'Schema della tabella quests non compatibile: verificare il database prima di avviare il server.'
    );
  }

  if (!('participationConditions' in questColumns)) {
    await queryInterface.addColumn('quests', 'participationConditions', {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null
    });
  }
}
