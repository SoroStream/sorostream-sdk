import { describe, it, expect } from 'vitest';
import { PluginRegistry } from '../src/pluginRegistry';
import type { SoroStreamPlugin } from '../src/types';

/** #1083: ordering after register, unregister, then register under a name still in use. */
describe('PluginRegistry order across unregister and re-register (#1083)', () => {
  const plugin = (id: string): SoroStreamPlugin =>
    ({ before: async () => undefined, name: id }) as unknown as SoroStreamPlugin;

  it('keeps registration order for the remaining plugins after an unregister', () => {
    const registry = new PluginRegistry();
    const a = plugin('a');
    const b = plugin('b');
    const c = plugin('c');
    registry.register(a, { name: 'a' });
    registry.register(b, { name: 'b' });
    registry.register(c, { name: 'c' });

    expect(registry.unregister('b')).toBe(true);
    expect(registry.list()).toEqual([a, c]);

    const d = plugin('d');
    registry.register(d, { name: 'd' });
    expect(registry.list()).toEqual([a, c, d]);
  });

  it('adds a second plugin under a name that is still active without replacing the first', () => {
    const registry = new PluginRegistry();
    const first = plugin('x1');
    const second = plugin('x2');
    registry.register(first, { name: 'dup' });
    registry.register(second, { name: 'dup' });

    expect(registry.list()).toEqual([first, second]);
  });

  it('removes every plugin under a shared name, then accepts a new one', () => {
    const registry = new PluginRegistry();
    const first = plugin('x1');
    const second = plugin('x2');
    const fresh = plugin('x3');
    registry.register(first, { name: 'dup' });
    registry.register(second, { name: 'dup' });

    expect(registry.unregister('dup')).toBe(true);
    expect(registry.list()).toEqual([]);

    registry.register(fresh, { name: 'dup' });
    expect(registry.list()).toEqual([fresh]);
  });
});
