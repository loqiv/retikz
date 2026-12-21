import { resolveCoreProviderDependencies } from '@retikz/core';
import { SceneRuntime, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { expect, it } from 'vitest';

import { tree } from '../../src/collection';
import { compileTestResult } from '../helpers/compilation';

it('Tree自动装配并保留root稀疏Source', () => {
  for (const root of ['leaf', { content: 'parent', children: [null] }, null]) {
    const expectedRoot = structuredClone(root);
    const normalized = normalizeScene(scene({ children: [tree({ root })] }));
    expect(normalized.ir.children).toStrictEqual([{ namespace: 'standard', type: 'tree', root: expectedRoot }]);
    const options = resolveCoreProviderDependencies({ contributions: normalized.contributions });
    const result = compileTestResult(normalized.ir, options);
    const svg = renderToSvg(result.scene);
    if (root === null) expect(svg).not.toContain('<text');
    else expect(svg).toContain(typeof root === 'string' ? root : root.content);
  }
});

it('重复节点身份的更新失败后保留上一棵完整树', () => {
  const controller = SceneRuntime.fromInput(scene({ children: [tree({ root: { id: 'parent', children: ['A'] } })] }));
  try {
    const previous = controller.current.compilation.result.scene;
    expect(() =>
      controller.replace(scene({ children: [tree({ root: { id: 'same', children: [{ id: 'same' }] } })] })),
    ).toThrow();
    expect(controller.current.compilation.result.scene).toEqual(previous);
  } finally {
    controller.dispose();
  }
});
