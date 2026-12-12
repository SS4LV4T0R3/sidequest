import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { App } from './app/App';
import { routes } from './app/appRoutes';

bootstrapApplication(App, {
  providers: [provideHttpClient(), provideRouter(routes)]
}).catch((err) => console.error(err));
