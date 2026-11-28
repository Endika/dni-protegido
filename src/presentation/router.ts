export type ScreenId =
  | 'home'
  | 'capture'
  | 'frame'
  | 'review'
  | 'fields'
  | 'summary'
  | 'done'
  | 'check'
  | 'registry'
  | 'help';

export interface Route {
  screen: ScreenId;
  state?: Record<string, unknown>;
}

export interface Router {
  current(): Route;
  navigate(screen: ScreenId, state?: Record<string, unknown>): void;
  /** Shows a route that is already in the browser history, such as after Back. */
  restore(route: Route): void;
  subscribe(listener: (route: Route) => void): () => void;
  /** Called only for new steps, not for restores. */
  onNavigate(listener: (route: Route) => void): () => void;
}

export function createRouter(): Router {
  let route: Route = { screen: 'home' };
  const listeners = new Set<(route: Route) => void>();
  const steps = new Set<(route: Route) => void>();
  const show = (next: Route) => {
    route = next;
    listeners.forEach((listener) => listener(route));
  };
  return {
    current: () => route,
    navigate(screen, state) {
      const next: Route = state ? { screen, state } : { screen };
      steps.forEach((listener) => listener(next));
      show(next);
    },
    restore: show,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onNavigate(listener) {
      steps.add(listener);
      return () => steps.delete(listener);
    },
  };
}

export const router = createRouter();
export const navigate = router.navigate;
