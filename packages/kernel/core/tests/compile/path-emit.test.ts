import { expect, it } from 'vitest';

import { composeScopeTransform, createBoundaryStore, createPaintRegistry, fallbackMeasurer } from '../../src';
import { compilePath, emitPath } from '../../src/compile/path';
import type { PathCompileContext } from '../../src/compile/path';
import { resolvePathWithBuiltinProviders } from '../resolve/path-helper';

it('独立绘制命中整体缓存时仍校验布局真实性和空值配对', () => {
  const resolution = resolvePathWithBuiltinProviders({
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [40, 0] },
    ],
  });
  const context: PathCompileContext = {
    scopeChain: [],
    targetResolver: { pointOfTarget: target => (Array.isArray(target) ? target : null) },
    round: Math.round,
    measureText: fallbackMeasurer,
    boundaryStore: createBoundaryStore(),
    registerPaint: createPaintRegistry(Math.round).register,
    resolveTransform: composeScopeTransform,
    onWarn: () => {},
  };
  const { layout, emit } = compilePath(resolution, context);
  if (!layout.overall || !emit.overall) throw new Error('Expected a drawable path.');
  const copy = { ...layout.overall };
  expect(emitPath(resolution, layout, context, emit)).toBe(emit);
  expect(() => emitPath(resolution, { overall: copy }, context, emit)).toThrow(/not authentic/);
  expect(() => emitPath(resolution, layout, context, { overall: null })).toThrow(/matching layout/);
  expect(() => emitPath(resolution, { overall: null }, context, emit)).toThrow(/matching layout/);
});
