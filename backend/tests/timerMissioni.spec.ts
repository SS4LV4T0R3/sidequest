import { TimerMissioni } from '../src/services/TimerMissioni';

describe('TimerMissioni', () => {
  const timer = new TimerMissioni();
  const acceptedAt = new Date('2026-10-20T08:00:00.000Z');

  it('non assegna una scadenza alle missioni ordinarie', () => {
    expect(timer.calcolaScadenza('ORDINARIA', acceptedAt)).toBeNull();
  });

  it('calcola la durata senza modificare la data di accettazione', () => {
    const originale = acceptedAt.getTime();
    expect(timer.calcolaScadenza('SEGRETA_A_TEMPO', acceptedAt, 1)?.toISOString()).toBe('2026-10-20T08:01:00.000Z');
    expect(acceptedAt.getTime()).toBe(originale);
  });

  for (const durata of [undefined, 0, -1, 0.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    it(`rifiuta una durata non valida: ${durata}`, () => {
      expect(() => timer.calcolaScadenza('SEGRETA_A_TEMPO', acceptedAt, durata)).toThrow();
    });
  }

  it('rifiuta una data di accettazione non valida', () => {
    expect(() => timer.calcolaScadenza('ORDINARIA', new Date(Number.NaN))).toThrowError(/acceptedAt/);
  });

  it('rifiuta una scadenza fuori dai limiti di Date', () => {
    expect(() => timer.calcolaScadenza('SEGRETA_A_TEMPO', new Date(8_640_000_000_000_000), 1)).toThrowError(/expiresAt/);
  });

  for (const [stagione, accettazione, oraUtc, oraLocale] of [
    ['primavera', '2027-03-28T01:50:00+01:00', '2027-03-28T01:20:00.000Z', '03:20'],
    ['autunno', '2026-10-25T02:50:00+02:00', '2026-10-25T01:20:00.000Z', '02:20']
  ]) {
    it(`mantiene la durata al cambio d'ora in ${stagione}`, () => {
      const scadenza = timer.calcolaScadenza('SEGRETA_A_TEMPO', new Date(accettazione), 30);
      if (!scadenza) throw new Error('Scadenza mancante');
      expect(scadenza.toISOString()).toBe(oraUtc);
      expect(new Intl.DateTimeFormat('it-IT', {
        timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).format(scadenza)).toBe(oraLocale);
    });
  }

  it('restituisce tempo residuo assente per una missione ordinaria', () => {
    expect(timer.calcolaTempoRimasto(null, acceptedAt)).toEqual({ scaduta: false, secondiRimasti: null });
  });

  const limiti = [
    [-1, true, 0], [0, true, 0], [1, false, 1],
    [999, false, 1], [1000, false, 1], [1001, false, 2]
  ] as const;
  for (const [differenza, scaduta, secondiRimasti] of limiti) {
    it(`controlla una scadenza a ${differenza} ms dall'ora del server`, () => {
      expect(timer.calcolaTempoRimasto(new Date(acceptedAt.getTime() + differenza), acceptedAt)).toEqual({ scaduta, secondiRimasti });
    });
  }

  it('usa l’ora server fornita a ogni valutazione', () => {
    const scadenza = new Date('2026-10-20T08:01:00.000Z');
    expect(timer.calcolaTempoRimasto(scadenza, acceptedAt).secondiRimasti).toBe(60);
    expect(timer.calcolaTempoRimasto(scadenza, scadenza).scaduta).toBeTrue();
  });

  it('rifiuta una scadenza non valida', () => {
    expect(() => timer.calcolaTempoRimasto(new Date(Number.NaN), acceptedAt)).toThrowError(/expiresAt/);
  });

  it('rifiuta un orologio server non valido', () => {
    expect(() => timer.calcolaTempoRimasto(null, new Date(Number.NaN))).toThrowError(/serverNow/);
  });
});
