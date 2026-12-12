import type { TipoMissione } from '../models/Missione';

export class TimerMissioni {
  private controllaData(data: Date, campo: string): void {
    if (!(data instanceof Date) || !Number.isFinite(data.getTime())) {
      throw new TypeError(`${campo} deve essere una data valida`);
    }
  }

  public calcolaScadenza(
    tipo: TipoMissione,
    accettataIl: Date,
    durataMinuti?: number
  ): Date | null {
    this.controllaData(accettataIl, 'acceptedAt');
    if (tipo === 'ORDINARIA') {
      return null;
    }
    if (tipo !== 'SEGRETA_A_TEMPO') {
      throw new Error('Modalità di missione sconosciuta');
    }
    if (durataMinuti === undefined || !Number.isSafeInteger(durataMinuti) || durataMinuti <= 0) {
      throw new Error('La durata deve essere un numero intero positivo.');
    }
    const durataMs = durataMinuti * 60 * 1000;
    if (!Number.isSafeInteger(durataMs)) {
      throw new TypeError('Durata troppo lunga.');
    }
    const scadenza = new Date(accettataIl.getTime() + durataMs);
    this.controllaData(scadenza, 'expiresAt');
    return scadenza;
  }

  public calcolaTempoRimasto(scadenza: Date | null, oraServer: Date): {
    scaduta: boolean;
    secondiRimasti: number | null;
  } {
    this.controllaData(oraServer, 'serverNow');
    if (scadenza === null) {
      return { scaduta: false, secondiRimasti: null };
    }
    this.controllaData(scadenza, 'expiresAt');
    const millisecondiRimasti = scadenza.getTime() - oraServer.getTime();
    if (millisecondiRimasti <= 0) {
      return { scaduta: true, secondiRimasti: 0 };
    }
    return {
      scaduta: false,
      secondiRimasti: Math.ceil(millisecondiRimasti / 1000)
    };
  }
}
