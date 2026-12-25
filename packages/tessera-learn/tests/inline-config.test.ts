import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { buildInlineConfig } from '../src/plugin/inline-config.js';

describe('buildInlineConfig', () => {
  const courseRoot = resolve('/ws/courses/getting-started');
  const workspaceRoot = resolve('/ws');

  it('roots Vite at the course root', () => {
    const config = buildInlineConfig(courseRoot, workspaceRoot);
    expect(config.root).toBe(courseRoot);
  });

  it('maps $shared to <workspaceRoot>/shared', () => {
    const config = buildInlineConfig(courseRoot, workspaceRoot);
    const alias = (config.resolve?.alias ?? {}) as Record<string, string>;
    expect(alias.$shared).toBe(resolve(workspaceRoot, 'shared'));
  });

  it('allows the dev server to serve files from the workspace root', () => {
    const config = buildInlineConfig(courseRoot, workspaceRoot);
    expect(config.server?.fs?.allow).toContain(workspaceRoot);
  });
});
