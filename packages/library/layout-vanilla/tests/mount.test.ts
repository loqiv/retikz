// @vitest-environment jsdom
import { scene } from '@retikz/vanilla';
import { mountSceneView } from '@retikz/vanilla/dom';
import { expect, it } from 'vitest';

import { flexLayout } from '../src';

it('替换布局输入后 SVG 宿主显示新子项，不保留旧内容', () => {
  const input = (text: string) =>
    scene({
      children: [
        flexLayout({
          gap: 12,
          children: [text, 'fixed'].map(label => ({
            child: { type: 'node', position: [0, 0], layout: { padding: 0 }, text: label },
          })),
        }),
      ],
    });
  const container = document.createElement('div');
  const view = mountSceneView(container, input('before'), {
    compile: { measureText: text => ({ width: text.length * 8, height: 16 }) },
  });
  const labels = () =>
    Array.from(container.querySelectorAll('text'), el => [
      el.textContent,
      el.closest('g[transform]')?.getAttribute('transform'),
    ]);
  try {
    expect(labels()).toEqual([
      ['before', expect.stringContaining('translate(24 ')],
      ['fixed', expect.stringContaining('translate(80 ')],
    ]);
    view.replace(input('after'));
    expect(labels()).toEqual([
      ['after', expect.stringContaining('translate(20 ')],
      ['fixed', expect.stringContaining('translate(72 ')],
    ]);
  } finally {
    view.dispose();
  }
  expect(container.childElementCount).toBe(0);
});
