import { SceneRuntime, compileToScene } from '@retikz/vanilla';
import { expect, it } from 'vitest';

import { branchDiagram, branchDiagramInputEmbedAdapter } from '../src/branch';

it('Branch 编译选项与显式 undefined 的 Graph 扩展键不进入 Source', () => {
  const embed = branchDiagram({
    nodes: [{ id: 'a' }],
    branches: [{ id: 'main', nodes: ['a'] }],
    defaultBranchLayout: 'lanes',
    relationRoles: undefined,
  });
  const { node } = branchDiagramInputEmbedAdapter.lower(embed.props, {
    id: 'branch',
    kind: branchDiagramInputEmbedAdapter.kind,
    identityPath: ['branch'],
  });
  expect(node).not.toHaveProperty('defaultBranchLayout');
  expect(node).not.toHaveProperty('relationRoles');
});

it('通过同步 Vanilla 嵌入编译 Branch', () => {
  const result = compileToScene(
    {
      type: 'scene',
      children: [
        branchDiagram({
          nodes: [{ id: 'a', labels: [{ text: 'A' }] }, { id: 'b' }],
          branches: [{ id: 'main', nodes: ['a', 'b'] }],
        }),
      ],
    },
    { reconciler: { shouldCaptureArtifacts: true } },
  );

  expect(result.artifacts?.some(artifact => artifact.type === 'branch')).toBe(true);
  expect(JSON.stringify(result.scene)).toContain('A');
});

it('更新标签而不保留过时的演示内容', () => {
  const source = (visible: boolean) => ({
    type: 'scene' as const,
    children: [
      branchDiagram({
        nodes: [{ id: 'a', ...(visible ? { labels: [{ text: 'Visible label' }] } : {}) }],
        branches: [{ id: 'main', nodes: ['a'] }],
      }),
    ],
  });
  const controller = SceneRuntime.fromInput(source(true));

  try {
    const initial = controller.current.compilation.result;

    expect(JSON.stringify(initial.scene)).toContain('Visible label');

    controller.replace(source(false));

    expect(JSON.stringify(controller.current.compilation.result.scene)).not.toContain('Visible label');

    controller.replace(source(true));

    expect(controller.current.compilation.result.scene).toEqual(initial.scene);
  } finally {
    controller.dispose();
  }
});
