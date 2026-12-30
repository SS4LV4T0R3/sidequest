import { test, expect, type Page } from '@playwright/test';
import { ordinaria, segreta } from '../dati';
import { accedi, escludiTessereMappa } from './supporto';

test.beforeEach(async ({ page }) => {
  await escludiTessereMappa(page);
});

async function compilaMissione(page: Page, titolo: string) {
  await accedi(page);
  await page.goto('/missioni/nuova');
  await page.getByLabel('Titolo', { exact: true }).fill(titolo);
  await page.getByLabel('Presentazione').fill('Segui gli indizi lungo il molo.');
  await page.getByLabel('Categoria').fill('Esplorazione');
}

test('la bozza conserva il punto scelto e rimane privata', async ({ page, request }) => {
  await compilaMissione(page, 'Il molo al tramonto');
  await expect(page.getByText('Mappa non disponibile. Puoi inserire le coordinate a mano.')).toBeVisible();
  await page.getByLabel('Latitudine').fill('0');
  await page.getByRole('button', { name: 'Crea bozza missione' }).click();
  await expect(page.getByRole('alert')).toBeInViewport();
  await expect(page.getByRole('alert')).toContainText('latitudine');
  await page.getByRole('region', { name: /Punto sulla mappa/ }).click();
  await expect(page.getByLabel('Latitudine')).not.toHaveValue('');
  await expect(page.getByLabel('Longitudine')).not.toHaveValue('');
  await page.getByRole('button', { name: 'Crea bozza missione' }).click();

  await expect(page.getByText('Bozza privata', { exact: true })).toBeVisible();
  await expect(page.getByText('Bozza salvata.')).toBeVisible();
  await expect(page.getByText('Coordinate', { exact: true })).toBeVisible();
  const percorso = new URL(page.url()).pathname;
  const anonima = await request.get(percorso.replace('/missioni/', '/api/quests/'));
  expect(anonima.status()).toBe(404);

  await page.getByRole('button', { name: 'Pubblica missione' }).click();
  await expect(page.getByRole('alert')).toContainText('almeno un obiettivo');
  await page.getByRole('link', { name: 'Modifica' }).click();
  await expect(page.getByLabel('Latitudine')).not.toHaveValue('');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('Titolo', { exact: true }).fill('Il faro al tramonto');
  await page.getByRole('button', { name: 'Aggiungi obiettivo' }).click();
  await page.getByLabel('Titolo obiettivo').fill('Il faro');
  await page.getByLabel('Descrizione obiettivo').fill('Conta le finestre del faro.');
  await page.getByRole('button', { name: 'Salva modifiche' }).click();
  await expect(page.getByRole('heading', { name: 'Il faro al tramonto' })).toBeVisible();
  await expect(page.getByText('Conta le finestre del faro.')).toBeVisible();
});

test('una missione pubblicata appare nel catalogo', async ({ page }, testInfo) => {
  const titolo = 'La passeggiata sul molo ' + testInfo.project.name;
  await compilaMissione(page, titolo);
  await page.getByLabel('Titolo obiettivo').fill('Il faro');
  await page.getByLabel('Descrizione obiettivo').fill('Conta le finestre del faro.');
  await page.getByRole('button', { name: 'Crea bozza missione' }).click();
  await page.getByRole('button', { name: 'Pubblica missione' }).click();
  await expect(page.getByText('Disponibile', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Esci' }).click();
  await expect(page).toHaveURL(/\/accedi$/);
  await page.goto('/missioni');
  await expect(page.getByRole('link', { name: 'Apri missione: ' + titolo })).toBeVisible();
});

test('la ricerca e i filtri aggiornano sia l’elenco sia i pin', async ({ page, isMobile }) => {
  await page.goto('/missioni');
  await expect(page.getByRole('button', { name: 'Mostra missione: ' + segreta })).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: 'Filtri' }).click();
  await page.getByLabel('Titolo, descrizione o luogo').fill('CITTÀ');
  await page.getByLabel('Categoria').selectOption('Cultura');
  await page.getByLabel('Modalità').selectOption('ORDINARIA');
  await page.getByRole('button', { name: 'Cerca' }).click();

  await expect(page.getByRole('status')).toHaveText('1 missione');
  await expect(page.getByRole('link', { name: 'Apri missione: ' + ordinaria })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mostra missione: ' + ordinaria })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mostra missione: ' + segreta })).toHaveCount(0);
  const ricerca = page.url();
  await page.getByRole('link', { name: 'Apri missione: ' + ordinaria }).click();
  await page.getByRole('link', { name: 'Torna alle missioni' }).click();
  await expect(page).toHaveURL(ricerca);
  await expect(page.getByRole('status')).toHaveText('1 missione');
});

test('dal pin si apre la scheda della missione anche senza account', async ({ page }) => {
  await page.goto('/missioni');
  await expect(page.getByText('Mappa non disponibile. Puoi aprire le missioni dall’elenco.')).toBeVisible();
  await page.getByRole('button', { name: 'Mostra missione: ' + ordinaria }).click();
  await expect(page.getByRole('button', { name: 'Mostra missione: ' + ordinaria })).toHaveAttribute('aria-pressed', 'true');
  const scheda = page.getByRole('region', { name: ordinaria });
  await expect(scheda).toContainText('Piazza del Gesù');
  await scheda.getByRole('link', { name: 'Apri missione' }).click();
  await expect(page.getByRole('heading', { name: ordinaria })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Accedi per accettare' })).toBeVisible();
});

test('la tastiera apre la scheda e riporta il focus sul pin dopo la chiusura', async ({ page }) => {
  await page.goto('/missioni');
  const punto = page.getByRole('button', { name: 'Mostra missione: ' + ordinaria });
  await punto.press('Enter');
  const apri = page.getByRole('region', { name: ordinaria }).getByRole('link', { name: 'Apri missione' });
  await expect(apri).toBeFocused();
  await apri.press('Escape');
  await expect(apri).toHaveCount(0);
  await expect(punto).toBeFocused();
});

test('due missioni nello stesso punto sono entrambe raggiungibili dalla mappa', async ({ page }) => {
  await page.route('**/api/quests?*', async route => {
    const risposta = await route.fetch();
    const dati = await risposta.json();
    for (const missione of dati.quests) {
      missione.latitude = 40.85;
      missione.longitude = 14.25;
    }
    await route.fulfill({ json: dati });
  });
  await page.goto('/missioni');
  await page.getByRole('button', { name: 'Mostra missione: ' + ordinaria }).press('Enter');
  await page.getByRole('region', { name: ordinaria }).getByRole('link', { name: segreta }).click();
  await expect(page.getByRole('heading', { name: segreta })).toBeVisible();
});

test('ripete la stessa ricerca se il primo caricamento non è riuscito', async ({ page }) => {
  await page.route('**/api/quests?*', route => route.abort(), { times: 1 });
  await page.goto('/missioni');
  await expect(page.getByRole('alert')).toContainText('server non è raggiungibile');
  await page.getByRole('button', { name: 'Cerca' }).click();
  await expect(page.getByRole('link', { name: 'Apri missione: ' + ordinaria })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('un identificativo non decimale non apre una missione esistente', async ({ page }) => {
  await page.goto('/missioni/0x1');
  await expect(page.getByText('Missione non trovata o non accessibile.')).toBeVisible();
  await expect(page.getByRole('heading', { name: ordinaria })).toHaveCount(0);
});

test('se il dettaglio non si carica si può riprovare senza perdere la missione', async ({ page }) => {
  await page.goto('/missioni');
  await page.route(/\/api\/quests\/\d+$/, route => route.abort(), { times: 1 });
  await page.getByRole('link', { name: 'Apri missione: ' + ordinaria }).click();
  await expect(page.getByRole('alert')).toContainText('server non è raggiungibile');
  await expect(page.getByText('Missione non trovata o non accessibile.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Riprova' }).click();
  await expect(page.getByRole('heading', { name: ordinaria })).toBeVisible();
});

test('una pagina oltre gli ultimi risultati torna a una pagina valida', async ({ page }) => {
  await page.goto('/missioni?category=cultura&page=999');
  await expect(page).toHaveURL(/\/missioni\?category=cultura$/);
  await expect(page.getByRole('status')).toHaveText('1 missione');
  await expect(page.getByLabel('Categoria')).toHaveValue('Cultura');
  await expect(page.getByRole('link', { name: 'Apri missione: ' + ordinaria })).toBeVisible();
});
