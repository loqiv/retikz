import { convertReactToInputScene } from '@retikz/react';
import { chain } from '@retikz/standard-vanilla/collection';
import { compileToScene, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { expect, it } from 'vitest';

import { Chain, ChainCell, ChainParallel, ChainBranch, Matrix } from '../../src/collection';

it('JSX 与 Vanilla 的嵌套分支和空单元等价', () => {
  const jsx = convertReactToInputScene(
    <Chain>
      <ChainCell text="A" />
      <ChainParallel>
        <ChainBranch>
          <ChainCell text="B" />
        </ChainBranch>
        <ChainBranch>
          <ChainCell />
        </ChainBranch>
      </ChainParallel>
      <ChainCell text="E" />
    </Chain>,
  );
  const vanilla = scene({
    children: [
      chain({
        items: [
          { kind: 'cell', content: 'A' },
          { kind: 'parallel', branches: [{ items: [{ kind: 'cell', content: 'B' }] }, { items: [{ kind: 'cell' }] }] },
          { kind: 'cell', content: 'E' },
        ],
      }),
    ],
  });

  expect(normalizeScene(jsx).ir).toEqual(normalizeScene(vanilla).ir);
  expect(renderToSvg(compileToScene(jsx).scene)).toEqual(renderToSvg(compileToScene(vanilla).scene));
});
it('空容器及各输入来源与 Vanilla 归一化一致且无诊断', () => {
  for (const [element, child] of [
    [<Chain />, chain({ items: [] })],
    [<Chain skeleton={{ count: 2 }} />, chain({ skeleton: { count: 2 } })],
    [<Chain skeleton={{ labels: ['a', 'b'] }} />, chain({ skeleton: { labels: ['a', 'b'] } })],
    [
      <Chain skeleton={{ items: ['a', { branches: [['b'], ['c']] }, 'd'] }} />,
      chain({ skeleton: { items: ['a', { branches: [['b'], ['c']] }, 'd'] } }),
    ],
  ] as const) {
    const jsx = convertReactToInputScene(element);
    const vanilla = scene({ children: [child] });
    expect(normalizeScene(jsx).ir).toEqual(normalizeScene(vanilla).ir);
    const warnings: Array<string> = [];
    compileToScene(jsx, { compile: { onWarn: w => warnings.push(w.code) } });
    expect(warnings).toEqual([]);
  }
});
it('Chain 嵌套 Matrix 时自动装配并渲染子项', () => {
  const input = convertReactToInputScene(
    <Chain>
      <ChainCell>
        <Matrix items={[['nested-matrix']]} />
      </ChainCell>
      <ChainCell text="end" />
    </Chain>,
  );
  const warnings: Array<string> = [];
  const result = compileToScene(input, { compile: { onWarn: warning => warnings.push(warning.code) } });
  expect(warnings).toEqual([]);
  expect(renderToSvg(result.scene)).toContain('nested-matrix');
});
it('错误 marker 不能被静默忽略', () => {
  expect(() =>
    convertReactToInputScene(
      <Chain>
        <ChainBranch />
      </Chain>,
    ),
  ).toThrow();
});
