import type { IRChild, IRPath, IRScope } from '@retikz/core';
import { ribbonPathDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const paths = (child: IRChild): Array<IRPath> =>
  child.type === 'path' ? [child as IRPath] : child.type === 'scope' ? (child as IRScope).children.flatMap(paths) : [];

describe('LinkMark 色带', () => {
  const source = (properties: object, ribbon?: object) => ({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'rows' },
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    scales: ['x', 'y'].map(name => ({ name, type: 'linear', domain: [0, 10] })),
    marks: [
      {
        type: 'link',
        properties,
        encodings: {
          steps: [
            { kind: 'move', to: [0, 0] },
            { kind: 'cubic', control1: [40, 0], control2: [60, 80], to: [100, 80] },
          ],
          ...(ribbon === undefined ? {} : { ribbon }),
        },
      },
    ],
  });

  const lower = (properties: object, ribbon?: object, width = 12) =>
    paths(
      lowerPlotWithDataArtifact(
        PlotSchema.parse(source(properties, ribbon)),
        {
          rows: [
            { width, end: 4 },
            { width: width * 2, end: 8 },
          ],
        },
        { textMeasurer: measureLabel },
      ).child,
    );

  it('将下沉的曲线编译为与直接编写的色带相同的 Scene', () => {
    const [actual] = lower({
      kind: 'ribbon',
      stroke: 'none',
      fill: '#336699',
      ribbon: { width: { kind: 'fixed', value: 12 } },
    });
    const direct: IRPath = {
      type: 'path',
      kind: 'ribbon',
      style: actual.style,
      kindOptions: { width: { kind: 'fixed', value: 12 } },
      children: actual.children,
    };
    const compile = (path: IRPath) =>
      compileTestResult({ type: 'scene', version: 1, children: [path] }, { paths: [ribbonPathDefinition] }).scene;
    expect(compile(actual)).toEqual(compile(direct));
    expect(compile(actual).primitives.length).toBeGreaterThan(0);
  });

  it('通过显式比例映射宽度，同时保持绘图位置不变', () => {
    const spec = source({ kind: 'ribbon' }, { width: { field: 'width', scale: 'width' } });
    const parsed = PlotSchema.parse({
      ...spec,
      scales: [...spec.scales, { name: 'width', type: 'linear', domain: [0, 20], range: [0, 10] }],
    });
    const [path] = paths(
      lowerPlotWithDataArtifact(parsed, { rows: [{ width: 12 }] }, { textMeasurer: measureLabel }).child,
    );
    expect(path.kindOptions?.width).toEqual({ kind: 'fixed', value: 6 });
    expect(path.children[0]).toMatchObject({ to: [0, 0] });
  });

  it('向每行色带实例提供字段填充', () => {
    const spec = source({ kind: 'ribbon' }, { width: 'width' });
    const parsed = PlotSchema.parse({
      ...spec,
      marks: [{ ...spec.marks[0], encodings: { ...spec.marks[0].encodings, fill: 'paint' } }],
    });
    const result = paths(
      lowerPlotWithDataArtifact(
        parsed,
        {
          rows: [
            { width: 8, paint: 'a' },
            { width: 9, paint: 'b' },
          ],
        },
        { textMeasurer: measureLabel },
      ).child,
    );
    expect(result[0].style?.fill).toBeDefined();
    expect(result[0].style?.fill).not.toEqual(result[1].style?.fill);
  });

  it('支持端点 LinkMark 的逐行色带宽度', () => {
    const spec = source({ kind: 'ribbon' });
    const parsed = PlotSchema.parse({
      ...spec,
      marks: [
        {
          type: 'link',
          properties: { kind: 'ribbon', fill: '#336699' },
          encodings: {
            from: { x: { field: 'x1' }, y: { field: 'y1' } },
            to: { x: { field: 'x2' }, y: { field: 'y2' } },
            ribbon: { width: 'width' },
          },
        },
      ],
    });
    const result = paths(
      lowerPlotWithDataArtifact(
        parsed,
        {
          rows: [
            { x1: 1, y1: 2, x2: 4, y2: 6, width: 8 },
            { x1: 2, y1: 3, x2: 8, y2: 7, width: 20 },
          ],
        },
        { textMeasurer: measureLabel },
      ).child,
    );
    expect(result).toHaveLength(2);
    expect(result.map(item => item.kindOptions?.width)).toEqual([
      { kind: 'fixed', value: 8 },
      { kind: 'fixed', value: 20 },
    ]);
  });

  it('绑定每行宽度并保留中心线，支持 profile 常量实例、taper 零宽度与负宽度跳过', () => {
    const perRow = lower({ kind: 'ribbon' }, { width: 'width' });
    expect(perRow).toHaveLength(2);
    expect(perRow.map(path => path.kindOptions?.width)).toEqual([
      { kind: 'fixed', value: 12 },
      { kind: 'fixed', value: 24 },
    ]);
    expect(perRow[0].kind).toBe('ribbon');
    expect(perRow[0].children[1]).toMatchObject({ kind: 'cubic', control1: [40, 0] });

    const profile = lower({
      kind: 'ribbon',
      ribbon: { width: { kind: 'profile', name: 'custom', params: { height: 8 } } },
      label: { text: 'flow', placement: 'inside' },
    });
    expect(profile).toHaveLength(1);
    expect(profile[0].kindOptions).toMatchObject({
      width: { kind: 'profile', name: 'custom', params: { height: 8 } },
      label: { text: 'flow', placement: 'inside' },
    });
    expect(profile[0].label).toBeUndefined();

    expect(lower({ kind: 'ribbon' }, { width: 'width', endWidth: 'end' }, 0)[0].kindOptions?.width).toEqual({
      kind: 'taper',
      start: 0,
      end: 4,
    });
    expect(lower({ kind: 'ribbon' }, { width: 'width' }, -1)).toEqual([]);
  });
});

describe('LinkMark 投影路径步骤构建', () => {
  const lower = (
    steps: Array<unknown>,
    rows = [
      { x: 2, y: 3 },
      { x: 8, y: 7 },
    ],
  ) =>
    lowerPlotWithDataArtifact(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'data' },
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [{ type: 'link', encodings: { steps } }],
      }),
      { data: rows },
      { textMeasurer: measureLabel },
    ).child;

  it('保留构造路径的端点箭头并生成 Scene 箭头', () => {
    const output = lowerPlotWithDataArtifact(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'data' },
        coordinate: { type: 'cartesian2D' },
        scales: [],
        marks: [
          {
            type: 'link',
            encodings: {
              steps: [
                { kind: 'move', to: [0, 0] },
                { kind: 'line', to: [100, 0] },
              ],
            },
            properties: { arrow: { end: { length: 7 } } },
          },
        ],
      }),
      { data: [] },
      { textMeasurer: measureLabel },
    ).child;
    const path = paths(output)[0];
    expect(path.arrow).toEqual({ end: { length: 7 } });
    const scene = compileTestResult({ type: 'scene', version: 1, children: [path] }).scene;
    expect(scene.primitives[0]).toMatchObject({ type: 'path', arrowEnd: { markerWidth: 7 } });
  });

  it('包括推断域中的数据控制点，同时绘图坐标保持固定', () => {
    const compile = (maximum: number, domain?: [number, number]) =>
      lowerPlotWithDataArtifact(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'data' },
          coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
          scales: ['x', 'y'].map(name => ({ type: 'linear', name, domain, domainPadding: 0 })),
          marks: [
            {
              type: 'link',
              encodings: {
                steps: [
                  { kind: 'move', to: { x: { value: 0 }, y: { value: 0 } } },
                  {
                    kind: 'cubic',
                    to: { x: { value: 5 }, y: { value: 5 } },
                    control1: { x: { value: maximum }, y: { value: maximum } },
                    control2: [999, 999],
                  },
                ],
              },
            },
          ],
        }),
        { data: [] },
        { textMeasurer: measureLabel },
      ).child;
    expect(paths(compile(10))[0].children).toEqual(paths(compile(10, [0, 10]))[0].children);
    expect(paths(compile(20))[0].children).toEqual(paths(compile(20, [0, 20]))[0].children);
  });

  it('在其数据控制点的极坐标投影后构造三次曲线', () => {
    const point = { x: { value: 90 }, y: { value: 5 } };
    const source = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'data' },
      coordinate: { type: 'polar2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'link',
          encodings: {
            steps: [
              { kind: 'move', to: point },
              { kind: 'cubic', to: [0, 0], control1: point, control2: [10, 20] },
            ],
          },
        },
      ],
    });
    const output = paths(lowerPlotWithDataArtifact(source, { data: [] }, { textMeasurer: measureLabel }).child)[0]
      .children;
    expect(output).toHaveLength(2);
    const start = output[0];
    const curve = output[1];
    if (start.kind !== 'move' || curve.kind !== 'cubic') throw new Error('Expected move/cubic');
    expect(curve.control1).toEqual(start.to);
    expect(curve.control2).toEqual([10, 20]);
  });

  it('投影每一行并保留本地偏移量', () => {
    const result = lower([
      { kind: 'move', to: { x: { field: 'x' }, y: { field: 'y' } } },
      { kind: 'cubic', control1: [10, 20], control2: { x: { value: 5 }, y: { value: 5 } }, to: { relative: [30, 40] } },
    ]);
    const output = paths(result);
    expect(output).toHaveLength(2);
    expect(output[0].children[0]).not.toEqual(output[1].children[0]);
    expect(output[0].children[1]).toMatchObject({ kind: 'cubic', control1: [10, 20], to: { relative: [30, 40] } });
    expect(
      compileTestResult({ type: 'scene', version: 1, children: [result] }).scene.primitives.length,
    ).toBeGreaterThan(0);
  });

  it('为空字段数据创建 1 个常量实例和 0 个字段绑定实例', () => {
    expect(
      paths(
        lower([
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [20, 30] },
        ]),
      ),
    ).toHaveLength(1);
    expect(
      paths(
        lower(
          [
            { kind: 'move', to: [0, 0] },
            { kind: 'smooth', points: [{ x: { field: 'x' }, y: { field: 'y' } }] },
          ],
          [],
        ),
      ),
    ).toHaveLength(0);
  });

  it('整个实例在无效的投影位置上失败', () => {
    expect(() =>
      lower(
        [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: { x: { field: 'x' }, y: { field: 'y' } } },
        ],
        [{ x: NaN, y: 2 }],
      ),
    ).toThrow(/step/i);
  });
});
