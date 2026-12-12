import { Utente } from './Utente';
import { Missione } from './Missione';
import { Obiettivo } from './Obiettivo';
import { Partecipazione } from './Partecipazione';
import { Notifica } from './Notifica';
import { Sessione } from './Sessione';

Utente.hasMany(Missione, { foreignKey: 'authorId', as: 'createdQuests' });
Missione.belongsTo(Utente, { foreignKey: 'authorId', as: 'author' });

Missione.hasMany(Obiettivo, { foreignKey: 'questId', as: 'objectives', onDelete: 'CASCADE' });
Obiettivo.belongsTo(Missione, { foreignKey: 'questId', as: 'quest' });

Utente.hasMany(Partecipazione, { foreignKey: 'userId', as: 'participations' });
Partecipazione.belongsTo(Utente, { foreignKey: 'userId', as: 'user' });
Missione.hasMany(Partecipazione, { foreignKey: 'questId', as: 'participations' });
Partecipazione.belongsTo(Missione, { foreignKey: 'questId', as: 'quest' });

Utente.hasMany(Notifica, { foreignKey: 'userId', as: 'notifications' });
Notifica.belongsTo(Utente, { foreignKey: 'userId' });

Utente.hasMany(Sessione, { foreignKey: 'userId', as: 'sessions', onDelete: 'CASCADE' });
Sessione.belongsTo(Utente, { foreignKey: 'userId', as: 'user' });

export { Utente, Missione, Obiettivo, Partecipazione, Notifica, Sessione };
export type { DatiUtente } from './Utente';
export type { DatiMissione, TipoMissione, StatoMissione } from './Missione';
export type { AttributiObiettivo } from './Obiettivo';
