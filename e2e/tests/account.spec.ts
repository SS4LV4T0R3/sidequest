import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { fraseDiProva } from '../dati';
import { accedi } from './supporto';

test('la registrazione rimanda al login e conserva la destinazione richiesta', async ({ page }) => {
  const nickname = 'utente-' + randomUUID();
  await page.goto('/missioni/nuova');
  await page.getByRole('main').getByRole('link', { name: 'Registrati' }).click();
  await page.getByLabel('Email').fill(nickname + '@example.test');
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Password').fill(fraseDiProva);
  await page.getByRole('button', { name: 'Crea account' }).click();

  await expect(page).toHaveURL(/\/accedi\?returnUrl=%2Fmissioni%2Fnuova$/);
  await expect(page.getByText('Account creato. Ora puoi accedere.')).toBeVisible();
});

test('la password errata non concede una sessione', async ({ page }) => {
  await page.goto('/accedi');
  await page.getByLabel('Email').fill('lettore@example.test');
  await page.getByLabel('Password').fill('Una frase sbagliata');
  await page.getByRole('button', { name: 'Accedi' }).click();

  await expect(page.getByText('Email o password non corrette.')).toBeVisible();
  expect((await page.request.get('/api/users/me')).status()).toBe(401);
  await page.getByRole('main').getByRole('link', { name: 'Registrati' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('la sessione resta valida ricaricando il profilo', async ({ page }) => {
  await accedi(page);
  await page.reload();
  await expect(page.getByLabel('Nickname')).toHaveValue('Lettore');
});

test('il profilo conserva le modifiche alla biografia', async ({ page }, testInfo) => {
  await accedi(page);
  const bio = 'Cerco missioni di storia. Prova ' + testInfo.project.name;
  await page.getByLabel('Biografia').fill(bio);
  await page.getByRole('button', { name: 'Salva modifiche' }).click();
  await expect(page.getByText('Profilo aggiornato.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Biografia')).toHaveValue(bio);
});

test('il logout chiude il profilo anche nelle altre schede', async ({ page, context }) => {
  await accedi(page);
  const altraScheda = await context.newPage();
  await altraScheda.goto('/profilo');
  await expect(altraScheda.getByLabel('Nickname')).toHaveValue('Lettore');
  await page.getByRole('button', { name: 'Esci' }).click();
  await expect(page).toHaveURL(/\/accedi$/);
  await expect(altraScheda.getByRole('heading', { name: 'Accedi a SideQuest' })).toBeVisible();
  await expect(altraScheda.getByLabel('Nickname')).toHaveCount(0);

  await page.goto('/missioni/nuova');
  await expect(page.getByRole('heading', { name: 'Accedi a SideQuest' })).toBeVisible();
  expect((await page.request.get('/api/users/me')).status()).toBe(401);
});

test('un utente normale non può consultare gli account registrati', async ({ page }) => {
  await accedi(page);
  await expect(page.getByRole('button', { name: 'Account registrati' })).toHaveCount(0);
  expect((await page.request.get('/api/admin/users')).status()).toBe(403);
});

test('un amministratore può disattivare e riattivare un utente dal profilo', async ({ page }) => {
  await accedi(page, 'gestore@example.test');
  await page.route('**/api/admin/users?*', route => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Account registrati' }).click();
  await page.getByRole('button', { name: 'Riprova a caricare gli account' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const riga = page.getByRole('row').filter({ hasText: 'ospite@example.test' });
  await riga.getByRole('button', { name: 'Disattiva' }).click();
  await expect(riga.getByText('Disattivato', { exact: true })).toBeVisible();
  await riga.getByRole('button', { name: 'Riattiva' }).click();
  await expect(riga.getByText('Attivo', { exact: true })).toBeVisible();
});
