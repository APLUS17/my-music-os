// @vitest-environment node
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { themeBootScript } from '../themes';

/** Runs the pre-paint theme script against a fake page and reports what it set. */
function run(search: string) {
  const attrs: Record<string, string> = {};
  const root = { setAttribute: (k: string, v: string) => { attrs[k] = v; }, removeAttribute: (k: string) => { delete attrs[k]; } };
  const doc = { documentElement: root, querySelector: () => null, createElement: () => ({ setAttribute() {} }), head: { appendChild() {} } };
  const ctx = {
    location: { search },
    localStorage: { getItem: () => null, setItem() {} },
    document: doc,
    URLSearchParams,
    CustomEvent: class { constructor(public type: string, public init: unknown) {} },
    dispatchEvent() {},
  } as Record<string, unknown>;
  ctx.window = ctx;
  vm.runInNewContext(themeBootScript(), ctx);
  return attrs;
}

describe('theme boot script', () => {
  it('ignores names that only exist on every JavaScript object', () => {
    for (const bad of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      expect(run(`?theme=${bad}`)['data-theme']).toBeUndefined();
      expect(run(`?font=${bad}`)['data-font']).not.toBe(bad);
    }
  });
  it('still applies a real theme', () => {
    expect(run('?theme=linear')['data-theme']).toBe('linear');
  });
});
