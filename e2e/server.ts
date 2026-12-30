import path from 'node:path';
import { creaApplicazione } from '../backend/src/app';
import { config } from '../backend/src/config/environment';
import { preparaSchema } from '../backend/src/config/schema';
import { Partecipazione } from '../backend/src/models';
import { AccountService } from '../backend/src/services/AccountService';
import { MissioniService } from '../backend/src/services/MissioniService';
import { fraseDiProva, indizio, ordinaria, segreta } from './dati';

async function avvia() {
  if (config.nodeEnv !== 'test' || config.databaseStorage !== ':memory:') {
    throw new Error('I test Playwright richiedono SQLite in memoria.');
  }
  await preparaSchema();
  const account = new AccountService();
  const missioni = new MissioniService();
  const autore = await account.creaUtente({ nickname: 'Autore', email: 'autore@example.test', password: fraseDiProva });
  await account.creaUtente({ nickname: 'Lettore', email: 'lettore@example.test', password: fraseDiProva });
  await account.creaUtente({ nickname: 'Gestore', email: 'gestore@example.test', password: fraseDiProva }, 'ADMIN');
  await account.creaUtente({ nickname: 'Ospite', email: 'ospite@example.test', password: fraseDiProva });
  const ritardatario = await account.creaUtente({ nickname: 'Ritardatario', email: 'tardi@example.test', password: fraseDiProva });

  const fontane = await missioni.creaMissione(autore, {
    title: ordinaria, category: 'Cultura', mode: 'ORDINARIA',
    summary: 'Cerca una fontana in piazza.', locationName: 'Piazza del Gesù',
    latitude: 40.8472, longitude: 14.2519,
    objectives: [{ title: 'La fontana', description: 'Conta le vasche.' }]
  });
  await missioni.pubblicaMissione(autore, fontane.id);

  const portale = await missioni.creaMissione(autore, {
    title: segreta, category: 'Enigma', mode: 'SEGRETA_A_TEMPO', durationMinutes: 5,
    summary: 'Scopri quando è stato costruito il portale.', locationName: 'Via Duomo',
    latitude: 40.8527, longitude: 14.2593,
    objectives: [{ title: 'La data', description: indizio }]
  });
  await missioni.pubblicaMissione(autore, portale.id);

  // Una partecipazione già scaduta evita cinque minuti di attesa in ogni prova.
  const adesso = Date.now();
  await Partecipazione.create({
    userId: ritardatario.id, questId: portale.id,
    acceptedAt: new Date(adesso - 360_000), expiresAt: new Date(adesso - 60_000)
  });

  const frontend = path.resolve(__dirname, '../frontend/dist/sidequest-frontend/browser');
  creaApplicazione(frontend).listen(Number(config.port), '127.0.0.1');
}

avvia().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
