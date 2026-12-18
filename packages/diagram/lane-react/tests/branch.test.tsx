import { resolveCoreProviderDependencies } from '@retikz/core';
import { branchDiagram, normalizeBranchDiagram } from '@retikz/lane-vanilla/branch';
import { BranchDiagramSchema, createBranchDiagramProviderContribution } from '@retikz/lane/branch';
import { convertReactToInputScene } from '@retikz/react';
import { compileToScene, normalizeScene } from '@retikz/vanilla';
import { createElement } from 'react';
import { expect, it } from 'vitest';

import { RetikzLaneReactError, RetikzLaneReactErrorCode } from '../src';
import { Branch, BranchDiagram, BranchNode } from '../src/branch';
import { collectBranchDiagramInput } from '../src/branch/authoring';

it('将 React 关键元数据保留在持久节点和分支 props 之外', () => {
  const source = collectBranchDiagramInput(
    {
      children: [
        createElement(BranchNode, { key: 'node', id: 'a' }),
        createElement(Branch, { key: 'path', id: 'main', nodes: ['a'] }),
      ],
    },
    false,
  );

  expect(Object.getOwnPropertyNames(source.nodes[0])).toEqual(['id']);
  expect(Object.getOwnPropertyNames(source.branches[0])).toEqual(['id', 'nodes']);
});

it('React、Vanilla 与直接 IR 保留同一有序分支的编译结果', () => {
  const input = convertReactToInputScene(
    <BranchDiagram mainBranch="main">
      <BranchNode id="a" labels={[{ text: 'A' }]} />
      <BranchNode id="b" />
      <Branch id="main" nodes={['a', 'b']} />
    </BranchDiagram>,
  );
  const result = normalizeScene(input);
  const branch = {
    mainBranch: 'main',
    nodes: [{ id: 'a', labels: [{ text: 'A' }] }, { id: 'b' }],
    branches: [{ id: 'main', nodes: ['a', 'b'] }],
  };
  const direct = BranchDiagramSchema.parse(normalizeBranchDiagram(branch));

  expect(BranchDiagramSchema.parse(result.ir.children[0])).toEqual(direct);
  const reconciler = { shouldCaptureArtifacts: true };
  const reactResult = compileToScene(input, { reconciler });
  const vanillaResult = compileToScene({ type: 'scene', children: [branchDiagram(branch)] }, { reconciler });
  const irResult = compileToScene(
    { type: 'scene', children: [direct] },
    {
      compile: resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] }),
      reconciler,
    },
  );
  expect(reactResult.scene).toEqual(irResult.scene);
  expect(reactResult.artifacts?.map(artifact => artifact.value)).toEqual(
    irResult.artifacts?.map(artifact => artifact.value),
  );
  expect(vanillaResult.scene).toEqual(irResult.scene);
  expect(vanillaResult.artifacts?.map(artifact => artifact.value)).toEqual(
    irResult.artifacts?.map(artifact => artifact.value),
  );
});

it('拒绝任意子内容和嵌入的宿主属性', () => {
  expect(() => collectBranchDiagramInput({ style: undefined }, true)).toThrowError(
    expect.objectContaining({ code: RetikzLaneReactErrorCode.BranchHostPropsInvalid }),
  );
  expect(() =>
    convertReactToInputScene(
      <BranchDiagram>
        <div />
      </BranchDiagram>,
    ),
  ).toThrowError(
    expect.objectContaining({
      constructor: RetikzLaneReactError,
      code: RetikzLaneReactErrorCode.BranchChildInvalid,
    }),
  );
  expect(() =>
    convertReactToInputScene(
      <BranchDiagram width={600}>
        <BranchNode id="a" />
        <Branch id="main" nodes={['a']} />
      </BranchDiagram>,
    ),
  ).toThrowError(
    expect.objectContaining({
      constructor: RetikzLaneReactError,
      code: RetikzLaneReactErrorCode.BranchHostPropsInvalid,
    }),
  );
});

it('BranchDiagram 通过 itemKey 透传到 IR key（嵌入式与独立收集一致）', () => {
  const embedded = normalizeScene(
    convertReactToInputScene(
      <BranchDiagram key="rk-branch" itemKey="branch-1">
        <BranchNode id="a" />
        <Branch id="main" nodes={['a']} />
      </BranchDiagram>,
    ),
  );
  const standalone = collectBranchDiagramInput({ itemKey: 'branch-2' }, false);

  expect((embedded.ir.children[0] as Record<string, unknown>).key).toBe('branch-1');
  expect(standalone.key).toBe('branch-2');
});
