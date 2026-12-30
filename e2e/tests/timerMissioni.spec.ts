import { test, expect, devices, type Page } from '@playwright/test';
import { fraseDiProva, indizio, ordinaria, segreta } from '../dati';
import { accedi, apriMissione, escludiTessereMappa, nuovoPartecipante } from './supporto';

test.beforeEach(async ({ page }) => {
  await escludiTessereMappa(page);
});

async function accetta(page: Page) {
  const risposta = page.waitForResponse('**/api/quests/*/accept');
  await page.getByRole('button', { name: 'Accetta missione' }).click();
  const accettazione = await risposta;
  expect(accettazione.status()).toBe(200);
  const dati = await accettazione.json();
  await expect(page.getByRole('timer')).toBeVisible();
  const { acceptedAt, expiresAt } = dati.quest.participation;
  expect(Date.parse(expiresAt) - Date.parse(acceptedAt)).toBe(5 * 60_000);
  return { acceptedAt, expiresAt };
}

async function leggiSecondi(page: Page) {
  const testo = await page.getByRole('timer').innerText();
  const [minuti, secondi] = testo.split(':').map(Number);
  return minuti * 60 + secondi;
}

test('la missione ordinaria si accetta senza timer', async ({ page }) => {
  await nuovoPartecipante(page);
  await apriMissione(page, ordinaria);
  await page.getByRole('button', { name: 'Accetta missione' }).click();
  await expect(page.getByRole('article').getByText('Missione accettata.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Missione accettata.')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveCount(0);
});

test('il timer tiene conto del ritardo di rete e conserva la scadenza dopo la ricarica', async ({ page }) => {
  await page.clock.install();
  await nuovoPartecipante(page);
  await apriMissione(page, segreta);
  await expect(page.getByText(/Accetta la missione per vedere/)).toBeVisible();
  await expect(page.getByText(indizio)).toHaveCount(0);

  // La risposta del server arriva con 20 secondi di ritardo sul browser.
  await page.route('**/api/quests/*/accept', async route => {
    const risposta = await route.fetch();
    await page.clock.fastForward(20_000);
    await route.fulfill({ response: risposta });
  });
  const prima = await accetta(page);
  await expect(page.getByText(indizio)).toBeVisible();
  const residuo = await leggiSecondi(page);
  expect(residuo).toBeLessThanOrEqual(5 * 60 - 20);
  expect(residuo).toBeGreaterThan(4 * 60);
  await page.clock.setSystemTime(new Date('2020-01-01T10:00:00Z'));
  await page.clock.fastForward(10_000);
  await expect.poll(() => leggiSecondi(page)).toBeLessThanOrEqual(residuo - 10);

  const dettaglio = page.waitForResponse(/\/api\/quests\/\d+$/);
  await page.reload();
  const risposta = await dettaglio;
  const dati = await risposta.json();
  expect(dati.quest.participation.expiresAt).toBe(prima.expiresAt);
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(page.getByText(indizio)).toBeVisible();
});

test('due sessioni dello stesso utente condividono una sola scadenza', async ({ page, browser, baseURL, isMobile }) => {
  const email = await nuovoPartecipante(page);
  await apriMissione(page, segreta);

  const dispositivo = isMobile ? devices['Desktop Chrome'] : devices['Pixel 7'];
  const secondo = await browser.newContext({ ...dispositivo, baseURL });
  try {
    const altraPagina = await secondo.newPage();
    await accedi(altraPagina, email);
    await altraPagina.goto(page.url());
    await expect(altraPagina.getByRole('button', { name: 'Accetta missione' })).toBeVisible();

    const prima = await accetta(page);
    const seconda = await accetta(altraPagina);
    expect(seconda.acceptedAt).toBe(prima.acceptedAt);
    expect(seconda.expiresAt).toBe(prima.expiresAt);
    await expect(altraPagina.getByText(indizio)).toBeVisible();
  } finally {
    await secondo.close();
  }
});

test('senza rete gli obiettivi restano sospesi fino alla nuova verifica', async ({ page, context }) => {
  await page.clock.install();
  await nuovoPartecipante(page);
  await apriMissione(page, segreta);
  const prima = await accetta(page);
  await expect(page.getByText(indizio)).toBeVisible();

  await context.setOffline(true);
  await page.clock.fastForward(310_000);
  const riprova = page.getByRole('button', { name: 'Riprova' });
  await expect(riprova).toBeVisible();
  await expect(page.getByText(indizio)).toHaveCount(0);
  const fallita = page.waitForEvent('requestfailed', richiesta => /\/api\/quests\/\d+$/.test(richiesta.url()));
  await riprova.click();
  await fallita;
  await expect(riprova).toBeVisible();

  const verifica = page.waitForResponse(/\/api\/quests\/\d+$/);
  await context.setOffline(false);
  const risposta = await verifica;
  const dati = await risposta.json();
  expect(dati.quest.participation.expiresAt).toBe(prima.expiresAt);
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(page.getByText(indizio)).toBeVisible();
});

test('la scadenza del server chiude gli obiettivi anche con l’orologio locale indietro', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2020-01-01T10:00:00Z'));
  await apriMissione(page, segreta);
  const missione = page.url();
  await page.getByRole('link', { name: 'Accedi per accettare' }).click();
  await page.getByLabel('Email').fill('tardi@example.test');
  await page.getByLabel('Password').fill(fraseDiProva);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page).toHaveURL(missione);
  await expect(page.getByText('Tempo scaduto.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Gli obiettivi ora sono chiusi.')).toBeVisible();
  await expect(page.getByText(indizio)).toHaveCount(0);
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Accetta missione' })).toHaveCount(0);
});
