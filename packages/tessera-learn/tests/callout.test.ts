// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import Callout from '../src/components/Callout.svelte';
import { mountInBody } from './helpers/mount.js';

const mountCallout = (type: string) =>
  mountInBody(Callout, { props: { type, children: undefined } }).target;

describe('Callout', () => {
  it('draws a different hidden icon for each type', () => {
    const paths = ['info', 'warning', 'tip', 'important'].map((type) => {
      const icons = mountCallout(type).querySelectorAll('svg');
      expect(icons).toHaveLength(1);
      expect(icons[0].getAttribute('aria-hidden')).toBe('true');
      return icons[0].querySelector('path')!.getAttribute('d');
    });
    expect(paths.every(Boolean)).toBe(true);
    expect(new Set(paths).size).toBe(4);
  });

  it('renders an unknown type without an icon', () => {
    const target = mountCallout('nope');
    expect(target.querySelector('.tessera-callout')).not.toBeNull();
    expect(target.querySelector('.tessera-callout-icon')).toBeNull();
    expect(target.querySelector('svg')).toBeNull();
  });
});
