import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink],
  template: `
    <section class="panel narrow" aria-labelledby="not-found-title">
      <h1 id="not-found-title">Pagina non trovata</h1>
      <p>L’indirizzo richiesto non corrisponde a nessuna schermata di SideQuest.</p>
      <a class="button-link primary-link" routerLink="/missioni">Torna alle missioni</a>
    </section>
  `
})
export class NotFoundPage {}
