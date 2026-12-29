import { convertReactToInputScene } from '@retikz/react';
import { queue } from '@retikz/standard-vanilla/collection';
import { compileToScene, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { expect, it } from 'vitest';

import { Queue, QueueItem, Matrix, ArrayItem } from '../../src/collection';

it('JSX与Vanilla的样式、空格、进入箭头和容器配置等价', () => {
  const props = {
    padding: 12,
    border: { style: { dashPattern: [4, 2] } },
    arrow: { input: { style: { stroke: 'blue' as const }, arrowDetail: { shape: 'openStealth' } }, output: false },
  };
  const jsx = convertReactToInputScene(
    <Queue {...props}>
      <QueueItem text="A" />
      <QueueItem id="top" />
    </Queue>,
  );
  const vanilla = scene({ children: [queue({ ...props, items: [{ content: 'A' }, { id: 'top' }] })] });

  expect(normalizeScene(jsx).ir).toEqual(normalizeScene(vanilla).ir);
  expect(renderToSvg(compileToScene(jsx).scene)).toEqual(renderToSvg(compileToScene(vanilla).scene));
});
it('空容器及各输入来源与 Vanilla 归一化一致且无诊断', () => {
  for (const [element, child] of [
    [<Queue />, queue({ items: [] })],
    [<Queue skeleton={{ count: 2 }} />, queue({ skeleton: { count: 2 } })],
    [<Queue data={[{ a: [1] }]} />, queue({ data: [{ a: [1] }] })],
  ] as const) {
    const jsx = convertReactToInputScene(element);
    const vanilla = scene({ children: [child] });
    expect(normalizeScene(jsx).ir).toEqual(normalizeScene(vanilla).ir);
    const warnings: Array<string> = [];
    compileToScene(jsx, { compile: { onWarn: w => warnings.push(w.code) } });
    expect(warnings).toEqual([]);
  }
});
it('Queue 嵌套 Matrix 时自动装配并渲染子项', () => {
  const input = convertReactToInputScene(
    <Queue>
      <QueueItem>
        <Matrix items={[['nested-matrix']]} />
      </QueueItem>
    </Queue>,
  );
  const warnings: Array<string> = [];
  const result = compileToScene(input, { compile: { onWarn: warning => warnings.push(warning.code) } });
  expect(warnings).toEqual([]);
  expect(renderToSvg(result.scene)).toContain('nested-matrix');
});
it('其他容器marker不能冒充QueueItem', () => {
  expect(() =>
    convertReactToInputScene(
      <Queue>
        <ArrayItem />
      </Queue>,
    ),
  ).toThrow();
});
