import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import type { PlotLowerOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const geometry = (child: IRChild): Array<IRNode | IRPath> => {
  if (child.type === 'scope') return (child as IRScope).children.flatMap(geometry);
  if ((child.type === 'node' || child.type === 'path') && child.id !== 'chart.plotArea')
    return [child as IRNode | IRPath];
  return [];
};

const render = (mark: unknown, rows: Array<Record<string, string | number>> = [], options: PlotLowerOptions = {}) => {
  const source = PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'chart',
    data: { reference: 'rows' },
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    scales: [
      { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
      { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
    ],
    marks: [mark],
  });
  return geometry(lowerPlotCandidate(source, { rows }, { textMeasurer: measureLabel, ...options }).child);
};

describe('标记实例源与混合编码下沉', () => {
  const rows = [
    { x: 2, y: 3 },
    { x: 8, y: 7 },
  ];
  const fixedPoint = {
    type: 'point',
    encodings: { position: { x: { value: 5 }, y: { value: 5 } } },
  };

  it('使用空源或填充源渲染一个常量点', () => {
    expect(render(fixedPoint, [])).toHaveLength(1);
    expect(render(fixedPoint, rows)).toHaveLength(1);
    expect(render({ ...fixedPoint, transforms: [] }, rows)).toHaveLength(1);
  });

  it('在字段绑定记录上广播常量坐标且按数据空间投影，空源不回退', () => {
    const mark = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { value: 3 } } },
      properties: { autoPadding: false },
    };
    const points = render(mark, rows);
    const expected = render(
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: false },
      },
      [{ x: 2, y: 3 }],
    );
    expect(points).toHaveLength(2);
    expect(points[0]).not.toEqual(points[1]);
    expect(points[0]).toMatchObject({ position: expected[0].type === 'node' ? expected[0].position : undefined });
    expect(render(mark, [])).toHaveLength(0);
  });

  it('为每个结果记录渲染一条完整的边到边链接，并将字段绑定顶点保留在单条路径中', () => {
    const linkMark = {
      type: 'link',
      encodings: {
        from: { x: { fraction: 'start' }, y: { field: 'y' } },
        to: { x: { fraction: 'end' }, y: { field: 'y' } },
      },
    };
    expect(render(linkMark, rows)).toHaveLength(2);
    expect(render(linkMark, [])).toHaveLength(0);

    const pathMark = { type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } };
    expect(render(pathMark, rows).filter(child => child.type === 'path')).toHaveLength(1);
  });

  it('将真实的单个实例传递给锚点生成器，拒绝单实例索引模板，并校验字段模板重复 ID', () => {
    const generator = vi.fn(() => 'fixed');
    const points = render({ ...fixedPoint, anchorId: { generator: 'fixed' } }, rows, {
      anchorIdGenerators: { fixed: generator },
    });
    expect(generator).toHaveBeenCalledTimes(1);
    expect(generator.mock.calls[0]).toEqual([
      { kind: 'single' },
      expect.objectContaining({ plotId: 'chart', markIndex: 0 }),
    ]);
    expect(points[0]).toMatchObject({ id: 'chart.fixed' });
    expect(points[0]).not.toHaveProperty('meta.transformedIndex');

    expect(() => render({ ...fixedPoint, anchorId: { template: 'point.{index}' } }, rows)).toThrow(/index.*row/i);

    const templateMark = { ...fixedPoint, anchorId: { template: 'point.{field:x}' } };
    expect(render(templateMark, rows).map(point => point.id)).toEqual(['point.2', 'point.8']);
    expect(render(templateMark, [])).toHaveLength(0);
    expect(() => render(templateMark, [rows[0], rows[0]])).toThrow(/duplicate anchor/i);
  });

  it('点、路径（含基线闭合）与链接的 edge 端点与最终范围端点一致', () => {
    const [point] = render(
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { fraction: 'end' } } },
        properties: { autoPadding: false },
      },
      [{ x: 2 }],
    );
    const [annotation] = render({
      type: 'point',
      encodings: { position: { x: { value: 2 }, y: { fraction: 'end' } } },
      properties: {},
      contributeToDomain: false,
    });
    expect(point).toMatchObject({ position: annotation.type === 'node' ? annotation.position : undefined });

    for (const baseline of [undefined, { y: { value: 0 } }] as const) {
      const yRows = [{ y: 2 }, { y: 8 }];
      const [path] = render(
        {
          type: 'path',
          encodings: {
            position: { x: { fraction: 'end' }, y: { field: 'y' } },
            ...(baseline === undefined ? {} : { baseline }),
          },
          properties: {},
        },
        yRows,
      );
      const [expectedPath] = render(
        {
          type: 'path',
          encodings: {
            position: { x: { value: 10 }, y: { field: 'y' } },
            ...(baseline === undefined ? {} : { baseline }),
          },
          properties: {},
        },
        yRows,
      );
      expect(path).toBeDefined();
      expect(path).toEqual(expectedPath);
    }

    const linkOf = (x: { value: number } | { fraction: 'end' }) => ({
      type: 'link',
      encodings: {
        from: { x: { value: 0 }, y: { field: 'start' } },
        to: { x, y: { field: 'end' } },
      },
      properties: {},
    });
    const linkRows = [{ start: 2, end: 8 }];
    const actualLink = render(linkOf({ fraction: 'end' }), linkRows);
    const expectedLink = render(linkOf({ value: 10 }), linkRows);
    expect(expectedLink).toHaveLength(1);
    expect(actualLink).toEqual(expectedLink);
  });

  it('通过命名比例尺映射丝带宽度，并解析多标签索引与非位置行实例编码', () => {
    const ribbonSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'rows' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'width', domain: [0, 10], range: [2, 12] },
      ],
      marks: [
        {
          type: 'link',
          encodings: {
            from: { x: { value: 1 }, y: { value: 2 } },
            to: { x: { value: 8 }, y: { value: 6 } },
            ribbon: { width: { field: 'amount', scale: 'width' } },
          },
          properties: {
            kind: 'ribbon',
            ribbon: { width: { kind: 'fixed', value: 99 } },
          },
        },
      ],
    });
    const [ribbon] = geometry(
      lowerPlotCandidate(ribbonSpec, { rows: [{ amount: 5 }] }, { textMeasurer: measureLabel }).child,
    );
    expect(ribbon).toMatchObject({ kind: 'ribbon', kindOptions: { width: { kind: 'fixed', value: 7 } } });

    const [multiLabelNode] = render(
      {
        type: 'point',
        encodings: {
          position: { x: { field: 'x' }, y: { field: 'y' } },
          label: [{ text: 'a' }, { text: 'b' }],
        },
        properties: { label: [{ position: 'left', text: 'ignored' }, { position: 'right' }] },
      },
      [{ x: 2, y: 3, a: 'first', b: 'second' }],
    );
    expect(multiLabelNode).toMatchObject({
      label: [
        { position: 'left', text: 'first' },
        { position: 'right', text: 'second' },
      ],
    });

    const textBoundNodes = render(
      {
        type: 'point',
        encodings: { text: 'name', position: { x: { value: 2 }, y: { value: 3 } } },
        properties: { text: 'fallback' },
        contributeToDomain: false,
      },
      [{ name: 'one' }, { name: 'two' }],
    );
    expect(textBoundNodes.map(node => (node.type === 'node' ? node.text : undefined))).toEqual(['one', 'two']);
  });
});
