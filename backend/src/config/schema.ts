import { DataTypes, Transaction } from 'sequelize';
import { sequelize } from './database';
import { Missione } from '../models';
import { preparaTestoRicerca, campiRicerca } from '../models/Missione';

async function aggiornaRicerca(missione: Missione, transaction: Transaction): Promise<void> {
  try {
    await missione.update({ searchText: preparaTestoRicerca(missione) }, { hooks: false, silent: true, transaction });
  } catch (cause) {
    throw new Error(`Aggiornamento della ricerca fallito per la missione ${missione.id}`, { cause });
  }
}

// Converte solo i vecchi valori, senza toccare date e relazioni.
async function traduciStati(transaction: Transaction): Promise<void> {
  await sequelize.query(`
    UPDATE quests SET status = CASE status
      WHEN 'DRAFT' THEN 'BOZZA'
      WHEN 'PUBLISHED' THEN 'PUBBLICATA'
      WHEN 'ARCHIVED' THEN 'ARCHIVIATA'
    END
    WHERE status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')
  `, { transaction });

  await sequelize.query(`
    UPDATE quests SET mode = CASE mode
      WHEN 'ORDINARY' THEN 'ORDINARIA'
      WHEN 'SECRET_TIMED' THEN 'SEGRETA_A_TEMPO'
    END
    WHERE mode IN ('ORDINARY', 'SECRET_TIMED')
  `, { transaction });

  await sequelize.query(`
    UPDATE participations SET status = CASE status
      WHEN 'IN_PROGRESS' THEN 'IN_CORSO'
      WHEN 'COMPLETED' THEN 'COMPLETATA'
      WHEN 'ABANDONED' THEN 'ABBANDONATA'
      WHEN 'EXPIRED' THEN 'SCADUTA'
    END
    WHERE status IN ('IN_PROGRESS', 'COMPLETED', 'ABANDONED', 'EXPIRED')
  `, { transaction });
}

export async function preparaSchema(): Promise<void> {
  await sequelize.sync();
  const queryInterface = sequelize.getQueryInterface();

  await sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, async transaction => {
    const options = { transaction, logging: false as const };
    const colonneMissioni = await queryInterface.describeTable('quests', options);
    if (!('summary' in colonneMissioni)) {
      throw new Error(
        'Schema della tabella quests non compatibile: verificare il database prima di avviare il server.'
      );
    }
    if (!('participationConditions' in colonneMissioni)) {
      await queryInterface.addColumn('quests', 'participationConditions', {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: null
      }, options);
    }
    if (!('searchText' in colonneMissioni)) {
      await queryInterface.addColumn('quests', 'searchText', {
        type: DataTypes.JSON,
        allowNull: true
      }, options);
    }

    await traduciStati(transaction);
    const missioni = await Missione.findAll({
      attributes: ['id', ...campiRicerca],
      where: { searchText: null },
      order: [['id', 'ASC']],
      transaction
    });
    // Una scrittura alla volta sulla stessa connessione SQLite.
    for (const missione of missioni) {
      await aggiornaRicerca(missione, transaction);
    }
  });
}
