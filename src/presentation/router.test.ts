import { describe, expect, it, vi } from 'vitest';
import { createRouter } from './router';

describe('router', () => {
  it('starts on home', () => {
    expect(createRouter().current()).toEqual({ screen: 'home' });
  });

  it('navigates, carrying state, and notifies subscribers', () => {
    const router = createRouter();
    const listener = vi.fn();
    router.subscribe(listener);
    router.navigate('capture', { side: 'front' });
    expect(router.current()).toEqual({
      screen: 'capture',
      state: { side: 'front' },
    });
    expect(listener).toHaveBeenCalledWith(router.current());
  });

  it('stops notifying after unsubscribe', () => {
    const router = createRouter();
    const listener = vi.fn();
    const off = router.subscribe(listener);
    off();
    router.navigate('capture');
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('router history hooks', () => {
  it('tells onNavigate about new steps but not about restores', () => {
    const router = createRouter();
    const steps = vi.fn();
    const shown = vi.fn();
    const off = router.onNavigate(steps);
    router.subscribe(shown);
    router.navigate('review');
    router.restore({ screen: 'capture', state: { side: 'back' } });
    expect(steps).toHaveBeenCalledTimes(1);
    expect(steps).toHaveBeenCalledWith({ screen: 'review' });
    expect(shown).toHaveBeenCalledTimes(2);
    expect(router.current()).toEqual({
      screen: 'capture',
      state: { side: 'back' },
    });
    off();
    router.navigate('home');
    expect(steps).toHaveBeenCalledTimes(1);
  });
});
