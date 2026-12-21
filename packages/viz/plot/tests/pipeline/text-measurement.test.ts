import type { ScenePrimitive, TexLowerer, TextMeasurer } from '@retikz/core';
import { TrackLayoutArtifactSchema } from '@retikz/layout';
import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import type { GuideLowerer } from '../../src';
import {
  createCoordinateFrame,
  createPlotLineageLocator,
  createPlotLocator,
  defineCoordinate,
  lowerPlotWithLineage,
} from '../../src';
import { createPlotCompositeDefinitions } from '../../src/pipeline/expand';
import { PlotSchema } from '../../src/schemas';
import { nodeTextMeasurementOf } from '../../src/shared';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

/** 收集最终绘制的叶子图元，忽略分组层级 */
const leaves = (primitives: Array<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive => (primitive.type === 'group' ? leaves(primitive.children) : [primitive]));

/** 用可控字体度量编译真实 Plot，验证布局和最终文字消费同一宿主能力 */
const compileFrame = (
  measureText: TextMeasurer,
  extra: Record<string, unknown> = {},
  firstGroup = 'Alpha',
  fontSize = 16,
) => {
  const plot = PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    width: 480,
    height: 300,
    data: { reference: 'd' },
    scales: [
      { name: 'x', type: 'linear', domain: [0, 1], domainPadding: 0 },
      { name: 'y', type: 'linear', domain: [0, 1], domainPadding: 0 },
      { name: 'color', type: 'ordinal' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, color: { field: 'group', scale: 'color' } },
      },
    ],
    guides: [
      { type: 'axis', dimension: 'x' },
      { type: 'axis', dimension: 'y' },
    ],
    ...extra,
  });
  return compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [plot] },
    {
      composites: createPlotCompositeDefinitions({
        d: [
          { x: 0, y: 0, group: firstGroup },
          { x: 1, y: 1, group: '中文' },
        ],
      }),
      measureText,
      fontSize,
      padding: 0,
    },
  );
};

const compile = (...args: Parameters<typeof compileFrame>) => leaves(compileFrame(...args).scene.primitives);

const legendLabels = (...args: Parameters<typeof compileFrame>) => {
  const frame = compileFrame(...args);
  const tracks = frame.artifacts.filter(a => a.namespace === 'layout');
  expect(tracks).toHaveLength(1);
  const items = TrackLayoutArtifactSchema.parse(tracks[0].value).items;
  return items.map(item => {
    if (!item.slots[1]) throw new Error('Expected a positioned legend label');
    return item.slots[1].slotBounds;
  });
};

describe('Plot 使用 Core 文字测量参与布局', () => {
  it('独立下沉和两种定位器使用显式 Core 环境，与实际绘制位置一致', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'sample',
      data: { reference: 'd' },
      scales: [
        { name: 'x', type: 'linear', domain: [0, 1], domainPadding: 0 },
        { name: 'y', type: 'linear', domain: [0, 1], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        { type: 'axis', dimension: 'x', tickLabels: { font: { size: '1.5em' } } },
        { type: 'axis', dimension: 'y', tickLabels: { font: { size: '1.5em' } } },
      ],
    });
    const data = {
      d: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    };
    const measureText: TextMeasurer = (text, font) => ({ width: text.length * font.size, height: font.size });
    const environment = { compile: { measureText, fontSize: 20, padding: 0 } };
    const normal = compileTestResult(
      { version: 1, type: 'scene', children: [spec] },
      { ...environment.compile, composites: createPlotCompositeDefinitions(data) },
    ).scene;
    const lowered = lowerPlotWithLineage(spec, data, { environment });
    const standalone = compileTestResult(
      { version: 1, type: 'scene', children: lowered.children },
      environment.compile,
    ).scene;
    expect(leaves(standalone.primitives)).toEqual(leaves(normal.primitives));
    const points = leaves(normal.primitives).filter(p => p.type === 'ellipse');
    const locator = createPlotLocator(spec, data, { environment });
    const lineageLocator = createPlotLineageLocator(spec, data, { environment });
    for (const [index, point] of points.entries()) {
      expect(locator.datum(index)?.position).toEqual([point.cx, point.cy]);
      expect(lineageLocator.datum(index)?.anchor.position).toEqual([point.cx, point.cy]);
    }
    expect(createPlotLocator(spec, data, { environment: {} }).datum(0)?.position).not.toEqual(
      locator.datum(0)?.position,
    );
  });

  it('一维直角坐标的留白也使用宿主测量', () => {
    const extra = {
      coordinate: { type: 'cartesian1D', x: 'x' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' } } } }],
      guides: [{ type: 'axis', dimension: 'x' }],
    };
    const narrow = compile(text => ({ width: text.length * 4, height: 10 }), extra).filter(p => p.type === 'ellipse');
    const wide = compile(text => ({ width: text.length * 20, height: 10 }), extra).filter(p => p.type === 'ellipse');
    expect(wide[1].cx).toBeLessThan(narrow[1].cx);
  });

  it.each([16, 20])('轴与图例的 em 字号继承外层 %s，测量与数值字号绘制一致', inheritedSize => {
    const measure: TextMeasurer = (text, font) => ({ width: (text.length * font.size) / 2, height: font.size });
    const guides = (size: number | string) => ({
      guides: [
        { type: 'axis', dimension: 'x', tickLabels: { font: { size } }, title: { text: 'Time', font: { size } } },
        { type: 'axis', dimension: 'y', tickLabels: { font: { size } } },
        { type: 'legend', channel: 'color', scale: 'color', style: { label: { font: { size } } }, title: 'Legend' },
      ],
    });
    const relative = compile(measure, guides('1.5em'), 'Alpha', inheritedSize);
    const absolute = compile(measure, guides(inheritedSize * 1.5), 'Alpha', inheritedSize);
    expect(relative).toEqual(absolute);
    const labels = relative.filter(p => p.type === 'text').filter(p => !p.lines.some(line => line.text === 'Legend'));
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(p => p.fontSize === inheritedSize * 1.5)).toBe(true);
  });

  it('富文本标题按 run 字体测量并保持与刻度标签的间距', () => {
    const measure: TextMeasurer = (text, font) => ({ width: text.length * font.size, height: font.size });
    const titleOf = (size: number) =>
      compile(measure, {
        guides: [
          {
            type: 'axis',
            dimension: 'y',
            title: { text: [{ segments: [{ text: 'Rich', font: { size } }] }], rotate: 0 },
          },
        ],
      })
        .filter(p => p.type === 'text')
        .find(p => p.lines.some(line => line.text === 'Rich'))!;
    const small = titleOf(12);
    const large = titleOf(24);
    expect(large.measuredWidth).toBeGreaterThan(small.measuredWidth);
    expect(large.x).toBeLessThan(small.x);
    expect(large.x + large.measuredWidth).toBeCloseTo(small.x + small.measuredWidth);
  });

  it('旋转标签按宿主文字宽度增加底部空间', () => {
    const extra = { guides: [{ type: 'axis', dimension: 'x', tickLabels: { rotate: 90 } }] };
    const narrow = compile(text => ({ width: text.length * 4, height: 10 }), extra).filter(p => p.type === 'ellipse');
    const wide = compile(text => ({ width: text.length * 20, height: 10 }), extra).filter(p => p.type === 'ellipse');
    expect(wide[0].cy).toBeLessThan(narrow[0].cy);
  });

  it('多行图例的文字边界与相邻条目不重叠', () => {
    const [first, second] = legendLabels(
      text => ({ width: text.length * 8, height: 10 }),
      {
        guides: [
          {
            type: 'legend',
            channel: 'color',
            scale: 'color',
            position: 'right',
            orient: 'vertical',
            style: { label: { maxTextWidth: 20, lineHeight: 24 } },
          },
        ],
      },
      'Alpha\nBeta',
    );
    expect(first.height).toBeGreaterThan(24);
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
  });

  it('较宽的纵轴文字增大左留白，较高的横轴文字增大底部留白', () => {
    const small = compile(text => ({ width: text.length * 4, height: 10 })).filter(p => p.type === 'ellipse');
    const wide = compile(text => ({ width: text.length * 12, height: 10 })).filter(p => p.type === 'ellipse');
    const tall = compile(text => ({ width: text.length * 4, height: 10 }), {
      guides: [
        { type: 'axis', dimension: 'x', tickLabels: { lineHeight: 36 } },
        { type: 'axis', dimension: 'y' },
      ],
    }).filter(p => p.type === 'ellipse');
    expect(wide[0].cx).toBeGreaterThan(small[0].cx);
    expect(tall[0].cy).toBeLessThan(small[0].cy);
  });

  it('横向图例按实际中英文字宽移动后续条目', () => {
    const extra = {
      guides: [{ type: 'legend', channel: 'color', scale: 'color', position: 'bottom', orient: 'horizontal' }],
    };
    const [, small] = legendLabels(text => ({ width: text.length * 4, height: 10 }), extra);
    const [, wide] = legendLabels(text => ({ width: text.length * 12, height: 10 }), extra);
    expect(wide.x).toBeGreaterThan(small.x);
    expect(wide.width).toBeGreaterThan(small.width);
  });

  it('角向标签变宽时缩小极坐标绘图半径', () => {
    const extra = {
      coordinate: { type: 'polar2D', angle: 'x', radius: 'y' },
      guides: [{ type: 'axis', dimension: 'x' }],
    };
    const small = compile(text => ({ width: text.length * 4, height: 10 }), extra).filter(p => p.type === 'ellipse');
    const wide = compile(text => ({ width: text.length * 14, height: 10 }), extra).filter(p => p.type === 'ellipse');
    expect(Math.hypot(wide[1].cx - 240, wide[1].cy - 150)).toBeLessThan(
      Math.hypot(small[1].cx - 240, small[1].cy - 150),
    );
  });

  it('标签字体与字重参与测量并改变布局', () => {
    const measure: TextMeasurer = (text, font) => ({
      width: text.length * (font.family === 'Wide' && font.weight === 700 ? 16 : 4),
      height: font.size,
    });
    const small = compile(measure).filter(p => p.type === 'ellipse');
    const wide = compile(measure, {
      guides: [{ type: 'axis', dimension: 'y', tickLabels: { font: { family: 'Wide', weight: 'bold' } } }],
    }).filter(p => p.type === 'ellipse');
    expect(wide[0].cx).toBeGreaterThan(small[0].cx);
  });

  it('无字形路径但具正逻辑尺寸的 TeX 标题参与轴布局，显式空串占用逻辑行高，缺省正文跳过测量', () => {
    expect(nodeTextMeasurementOf({ type: 'node', position: [0, 0] }, 12)).toBeUndefined();

    const emptyLabelHeight = (lineHeight: number) => {
      const plot = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width: 480,
        height: 300,
        data: { reference: 'd' },
        scales: [
          { name: 'x', type: 'band' },
          { name: 'y', type: 'linear', domain: [0, 1], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          { type: 'axis', dimension: 'x', tickLabels: { lineHeight } },
          { type: 'axis', dimension: 'y', tickLabels: false },
        ],
      });
      const points = leaves(
        compileTestResult(
          { version: 1, type: 'scene', children: [plot] },
          {
            composites: createPlotCompositeDefinitions({
              d: [
                { x: '', y: 0 },
                { x: '', y: 1 },
              ],
            }),
            measureText: text => ({ width: text.length * 6, height: 10 }),
            padding: 0,
          },
        ).scene.primitives,
      ).filter(p => p.type === 'ellipse');
      return points[0].cy;
    };
    expect(emptyLabelHeight(40)).toBeLessThan(emptyLabelHeight(12));

    const texTitleY = (texHeight: number) => {
      const lowerTex: TexLowerer = () => ({ paths: [], width: 40, height: texHeight, depth: 2 });
      const plot = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        width: 480,
        height: 300,
        data: { reference: 'd' },
        scales: [
          { name: 'x', type: 'linear', domain: [0, 1], domainPadding: 0 },
          { name: 'y', type: 'linear', domain: [0, 1], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
        guides: [
          { type: 'axis', dimension: 'x', title: { text: [{ segments: [{ tex: 'x^2' }] }] } },
          { type: 'axis', dimension: 'y' },
        ],
      });
      const result = lowerPlotWithLineage(
        plot,
        {
          d: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
        { environment: { compile: { lowerTex, padding: 0 } } },
      );
      const findTitleNode = (children: ReadonlyArray<unknown>): number | undefined => {
        for (const child of children) {
          if (!child || typeof child !== 'object') continue;
          const record = child as {
            type?: string;
            text?: unknown;
            position?: [number, number];
            children?: Array<unknown>;
          };
          if (record.type === 'node' && Array.isArray(record.text)) return record.position?.[1];
          if (record.type === 'scope' && Array.isArray(record.children)) {
            const nested = findTitleNode(record.children);
            if (nested !== undefined) return nested;
          }
        }
        return undefined;
      };
      return findTitleNode(result.children)!;
    };
    expect(texTitleY(36)).toBeGreaterThan(texTitleY(12));
  });

  it('第三方 defineCoordinate 经入口作用域绑定的 textMeasurer 测量并调用 lowerGuide、lowerCustomAxis 与自定义 GuideLowerer', () => {
    const observed: { entryWidth?: number; syncedWidth?: number; customLoweredWidth?: number } = {};
    const customGuideLowerer: GuideLowerer = (_guide, ctx) => {
      const entryMeasured = ctx.textMeasurer({ text: 'custom' });
      const syncedMeasured = ctx.textMeasurer({ text: 'custom', font: { size: 30 } });
      observed.customLoweredWidth = entryMeasured.width;
      return {
        gridLayer: null,
        axisLayer: {
          type: 'scope',
          // 嵌套 Scope 覆写不会改变已绑定的入口 textMeasurer；显式同步字号后测量与输出保持一致
          defaults: { node: { style: { font: { size: 30 } } } },
          children: [
            { type: 'node', position: [syncedMeasured.width, 0], text: 'custom', style: { font: { size: 30 } } },
          ],
        },
      };
    };

    const customCoord = defineCoordinate({
      type: 'customProbeCoord',
      schema: strictObject({ type: literal('customProbeCoord') }),
      roles: ['x', 'y'],
      resolve: (_op, ctx) => {
        observed.entryWidth = ctx.textMeasurer({ text: 'ab' }).width;
        observed.syncedWidth = ctx.textMeasurer({ text: 'ab', font: { size: 30 } }).width;
        const xScale = ctx.buildPositionScale(
          ctx.resolveScaleForRole('x', undefined, ctx.collectRoleValues('x')),
          ctx.collectRoleValues('x'),
          [40, ctx.width - 20],
        );
        const yScale = ctx.buildPositionScale(
          ctx.resolveScaleForRole('y', undefined, ctx.collectRoleValues('y')),
          ctx.collectRoleValues('y'),
          [ctx.height - 40, 20],
        );
        const frame = createCoordinateFrame(
          'customProbeCoord',
          ['x', 'y'],
          values => [xScale.coordinate(values[0]), yScale.coordinate(values[1])],
          { roleScales: { x: xScale, y: yScale } },
        );
        const plotArea = { x: 40, y: 20, width: ctx.width - 60, height: ctx.height - 60 };
        const guideCtx = {
          textMeasurer: ctx.textMeasurer,
          plotArea,
          projectX: xScale,
          projectY: yScale,
          xTicks: xScale.ticks(),
          yTicks: yScale.ticks(),
          fontSize: ctx.fontSize,
        };
        const builtinGuide = ctx.lowerGuide(ctx.axisGuides[0], guideCtx, ctx.provenance);
        const customAxis = ctx.lowerCustomAxis(frame, ctx.axisGuides[1], ctx.fontSize, ctx.provenance);
        const manualGuide = customGuideLowerer(ctx.axisGuides[0], guideCtx, ctx.provenance);
        return {
          frame,
          plotArea,
          gridLayers: [],
          axisLayers: [builtinGuide.axisLayer, customAxis.axisLayer, manualGuide.axisLayer].filter(
            (layer): layer is NonNullable<typeof layer> => layer !== null,
          ),
        };
      },
    });

    const plot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      width: 400,
      height: 260,
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'customProbeCoord' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        { type: 'axis', dimension: 'x' },
        { type: 'axis', dimension: 'y' },
      ],
    });
    const measureText: TextMeasurer = (text, font) => ({ width: text.length * font.size, height: font.size });
    const compiled = compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'scope',
            defaults: { node: { style: { font: { size: 20 } } } },
            children: [plot],
          },
        ],
      },
      {
        composites: createPlotCompositeDefinitions(
          {
            d: [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ],
          },
          { definitions: { coordinates: [customCoord] } },
        ),
        measureText,
        padding: 0,
      },
    );

    // 继承 Plot 入口作用域 defaults.node.style.font.size = 20
    expect(observed.entryWidth).toBe(40);
    // 显式同步字号 30 时按 30 测量，不受嵌套 Scope 隐式影响
    expect(observed.syncedWidth).toBe(60);
    expect(observed.customLoweredWidth).toBe('custom'.length * 20);
    // 验证显式同步字号后的正式输出图元与显式测量宽度严格一致
    const customTextPrimitive = leaves(compiled.scene.primitives).find(
      primitive => primitive.type === 'text' && primitive.lines.some(line => line.text === 'custom'),
    );
    expect(customTextPrimitive?.type).toBe('text');
    if (customTextPrimitive?.type === 'text') {
      expect(customTextPrimitive.fontSize).toBe(30);
      expect(customTextPrimitive.measuredWidth).toBe('custom'.length * 30);
    }
  });
});
