import type { Route, Router } from './router';

type Win = Pick<Window, 'history' | 'addEventListener'>;

const HOME: Route = { screen: 'home' };

const isRoute = (v: unknown): v is Route =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as { screen?: unknown }).screen === 'string';

/**
 * Gives every step its own history entry, so the browser's Back button goes
 * to the previous step instead of leaving the app and losing the photos.
 */
export function bindHistory(router: Router, win: Win = window): void {
  win.history.replaceState(router.current(), '');
  router.onNavigate((route) => win.history.pushState(route, ''));
  win.addEventListener('popstate', (event) =>
    router.restore(isRoute(event.state) ? event.state : HOME),
  );
}
