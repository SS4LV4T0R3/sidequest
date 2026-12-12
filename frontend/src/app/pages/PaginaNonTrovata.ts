import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-non-trovata',
  imports: [RouterLink],
  template: `
    <section class="card shadow-sm rounded-4 p-3 p-sm-4 scheda-account mx-auto" aria-labelledby="titolo-non-trovata">
      <h1 class="d-flex align-items-center gap-2 mb-3" id="titolo-non-trovata"><span class="riquadro-icona"><span class="icona icona-bussola" aria-hidden="true"></span></span> Pagina non trovata</h1>
      <p class="text-body-secondary">L’indirizzo richiesto non corrisponde a nessuna schermata di SideQuest.</p>
      <a class="btn btn-primary align-self-start" routerLink="/missioni"><span class="icona icona-indietro" aria-hidden="true"></span> Torna alle missioni</a>
    </section>
  `
})
export class PaginaNonTrovata {}
