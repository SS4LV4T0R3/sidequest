import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { fraseDiProva } from '../dati';

export async function accedi(page: Page, email = 'lettore@example.test') {
  await page.goto('/accedi');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(fraseDiProva);
  await page.getByRole('button', { name: 'Accedi' }).click();
  await expect(page.getByRole('heading', { name: 'Il mio profilo' })).toBeVisible();
}

export async function nuovoPartecipante(page: Page) {
  const nickname = 'utente-' + randomUUID();
  const email = nickname + '@example.test';
  const risposta = await page.request.post('/api/auth/register', {
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    data: { nickname, email, password: fraseDiProva }
  });
  expect(risposta.status()).toBe(201);
  await accedi(page, email);
  return email;
}

export async function apriMissione(page: Page, titolo: string) {
  await page.goto('/missioni');
  await page.getByRole('link', { name: 'Apri missione: ' + titolo }).click();
  await expect(page.getByRole('heading', { name: titolo })).toBeVisible();
}

export async function escludiTessereMappa(page: Page) {
  // Leaflet resta attivo, senza scaricare immagini da OpenStreetMap.
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
}
