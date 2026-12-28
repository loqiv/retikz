import type { IRScene } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, defineTheme, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, string } from 'zod';

import { drawScene } from '../../src/canvas';
import { renderToSvgString } from '../../src/svg';
import { createSpyCanvasContext } from '../helpers/canvas-context';
import { compileTestResult } from '../helpers/compilation';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

const labeledBox = defineComposite({
  namespace: 'example',
  type: 'labeledBox',
  schema: CompositeBaseSchema.extend({
    namespace: literal('example'),
    type: literal('labeledBox'),
    text: string(),
  }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (node, _layout, context) => ({
    children: [
      {
        type: 'node',
        id: 'lb',
        position: [0, 0],
        shape: 'rectangle',
        text: node.text,
        style: {
          fill: context.theme.name === 'academic' && context.theme.mode === ThemeMode.Dark ? '#123456' : '#abcdef',
        },
      },
    ],
  }),
});

const ir: IRScene = {
  version: 1,
  type: 'scene',
  theme: { name: 'academic', mode: ThemeMode.Dark },
  children: [{ namespace: 'example', type: 'labeledBox', text: 'Hi' }],
};

const academicTheme = defineTheme({
  name: 'academic',
  resolve: () => ({
    tokens: {
      color: {
        foreground: { muted: '#666666' },
        status: { error: '#aa0000', success: '#00aa00', warning: '#aaaa00' },
      },
      palette: { categorical: ['#112233'] },
    },
  }),
});

describe('Tier 2 composite —— renderer 对照', () => {
  it('Theme-aware Composite 物化后的同一 Scene 由 SVG 与 Canvas 等价消费且不泄露 theme', () => {
    const { scene } = compileTestResult(ir, { composites: [labeledBox], themeDefinitions: [academicTheme] });
    const svg = renderToSvgString(scene, { idPrefix: 'r' });
    const ctx = createSpyCanvasContext();

    drawScene(ctx as unknown as CanvasRenderingContext2D, scene);

    expect(scene).not.toHaveProperty('theme');
    expect(svg).toContain('<rect');
    expect(svg).toContain('fill="#123456"');
    expect(
      ctx.calls.some(call => (call.name === 'fill' || call.name === 'fillRect') && call.fillStyle === '#123456'),
    ).toBe(true);
  });
});
