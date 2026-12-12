export function leggiCampo(dati: FormData, nome: string): string {
  const valore = dati.get(nome);
  return typeof valore === 'string' ? valore : '';
}
