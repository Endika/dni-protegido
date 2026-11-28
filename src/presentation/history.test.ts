import { describe, expect, it } from 'vitest';
import { bindHistory } from './history';
import { createRouter } from './router';

function fakeWindow() {
  const stack: unknown[] = [null];
  let index = 0;
  let onPop: ((e: { state: unknown }) => void) | undefined;
  const win = {
    history: {
      replaceState: (s: unknown) => void (stack[index] = s),
      pushState: (s: unknown) => {
        stack.length = index + 1;
        stack.push(s);
        index++;
      },
    },
    addEventListener: (_: string, fn: (e: { state: unknown }) => void) => {
      onPop = fn;
    },
  } as unknown as Window;
  return {
    stack,
    win,
    back() {
      index--;
      onPop!({ state: stack[index] });
    },
  };
}

describe('bindHistory', () => {
  it('pushes one entry per step and returns to the previous step on Back', () => {
    const router = createRouter();
    const h = fakeWindow();
    bindHistory(router, h.win);
    router.navigate('capture', { side: 'front' });
    router.navigate('review');
    expect(h.stack).toHaveLength(3);
    h.back();
    expect(router.current()).toEqual({
      screen: 'capture',
      state: { side: 'front' },
    });
    h.back();
    expect(router.current()).toEqual({ screen: 'home' });
  });

  it('falls back to home for an entry the app did not write', () => {
    const router = createRouter();
    const h = fakeWindow();
    bindHistory(router, h.win);
    router.navigate('review');
    h.stack[0] = null;
    h.back();
    expect(router.current()).toEqual({ screen: 'home' });
  });
});
