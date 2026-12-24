import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import { defineCoordinate, createCoordinateFrame } from '../../../src/contract';
import type { PlotsLoweringOptions } from '../../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import type { IRPlot } from '../../../src/schemas';
import { PlotSchema } from '../../../src/schemas';
import { nodeTextMeasurementOf } from '../../../src/shared';
import { measureLabel } from '../../helpers/text-measurement';

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const axisScopesOf = (scope: IRScope): Array<IRScope> =>
  scope.children.flatMap(child => {
    if (!isScope(child)) return [];
    const nested = axisScopesOf(child);
    return child.meta?.source === 'plot' && child.meta.layer === 'axis' ? [child, ...nested] : nested;
  });

const textNodesOf = (scope: IRScope): Array<IRNode> =>
  scope.children.flatMap(child => {
    if ('namespace' in child) return [];
    if (child.type === 'node') return child.text !== undefined ? [child] : [];
    if (child.type === 'scope') return textNodesOf(child);
    return [];
  });

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options?: PlotsLoweringOptions,
) =>
  lowerPlotWithDataArtifact(spec, datasets, {
    layout: { width: 420, height: 320 },
    provenance: true,
    ...options,
    textMeasurer: measureLabel,
  }).child as IRScope;

const normalizeAngleDiff = (a: number, b: number): number => {
  const diff = ((((a - b) % 360) + 540) % 360) - 180;
  return Math.abs(diff);
};

describe('坐标轴刻度标签与标题方向契约 (C14–C16)', () => {
  // C14: cartesian2D / cartesian1D(30°) / layout:false
  it('cartesian2D 与斜角 cartesian1D 支持 tickLabels.orientation 且默认保持屏幕水平', () => {
    const build1D = (tickLabels?: Record<string, unknown>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
        guides: [
          { type: 'axis', dimension: 'x', ticks: { values: [0, 5, 10] }, ...(tickLabels ? { tickLabels } : {}) },
        ],
      });

    // 默认（省略 orientation）：斜角轴上刻度标签仍保持屏幕水平（无旋转 / 0）
    const defaultLabels = textNodesOf(axisScopesOf(expandOf(build1D(), { d: [{ v: 0 }, { v: 10 }] }))[0]);
    expect(defaultLabels.every(node => (node.rotate ?? 0) === 0)).toBe(true);

    // horizontal / vertical / axis，且在 layout: false 下同样生效
    for (const layout of [undefined, false] as const) {
      const horiz = textNodesOf(
        axisScopesOf(
          expandOf(build1D({ orientation: 'horizontal', ...(layout === false ? { layout } : {}) }), {
            d: [{ v: 0 }, { v: 10 }],
          }),
        )[0],
      );
      expect(horiz.every(node => (node.rotate ?? 0) === 0)).toBe(true);

      const vert = textNodesOf(
        axisScopesOf(
          expandOf(build1D({ orientation: 'vertical', ...(layout === false ? { layout } : {}) }), {
            d: [{ v: 0 }, { v: 10 }],
          }),
        )[0],
      );
      expect(vert.every(node => node.rotate === -90)).toBe(true);

      const alongAxis = textNodesOf(
        axisScopesOf(
          expandOf(build1D({ orientation: 'axis', ...(layout === false ? { layout } : {}) }), {
            d: [{ v: 0 }, { v: 10 }],
          }),
        )[0],
      );
      expect(alongAxis.every(node => Math.abs((node.rotate ?? 0) - 30) < 1e-6)).toBe(true);
    }

    // 校验斜角 1D 轴刻度标签偏移无二次偏移：点到标签中心沿法向距离精确等于 tickLength(4) + gap(6) + 旋转后半法向支撑距
    const root = expandOf(build1D({ orientation: 'vertical', layout: false }), { d: [{ v: 0 }, { v: 5 }, { v: 10 }] });
    const midPoint = ((root.children[0] as IRScope).children[1] as IRNode).position as [number, number];
    const midLabel = textNodesOf(axisScopesOf(root)[0])[1];
    const normal: [number, number] = [-Math.sin(30 * DEG_TO_RAD), Math.cos(30 * DEG_TO_RAD)];
    const measured = measureLabel(nodeTextMeasurementOf(midLabel, 11)!);
    // rotate = -90° → rotated width = measured.height, rotated height = measured.width
    const expectedNormalOffset =
      4 + 6 + (Math.abs(normal[0]) * measured.height + Math.abs(normal[1]) * measured.width) / 2;
    const labelPos = midLabel.position as [number, number];
    const actualNormalOffset = (labelPos[0] - midPoint[0]) * normal[0] + (labelPos[1] - midPoint[1]) * normal[1];
    expect(actualNormalOffset).toBeCloseTo(expectedNormalOffset, 4);

    // cartesian2D y 轴 orientation: 'axis' 与 'vertical'
    const spec2D = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'xs', domain: [0, 10] },
        { type: 'linear', name: 'ys', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [
        { type: 'axis', dimension: 'x', ticks: { values: [0, 10] }, tickLabels: { orientation: 'vertical' } },
        { type: 'axis', dimension: 'y', ticks: { values: [0, 10] }, tickLabels: { orientation: 'axis' } },
      ],
    });
    const axes2D = axisScopesOf(
      expandOf(spec2D, {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      }),
    );
    expect(textNodesOf(axes2D[0]).every(node => node.rotate === -90)).toBe(true);
    // y 轴自下而上切向为 (0, -1) → -90°
    expect(textNodesOf(axes2D[1]).every(node => node.rotate === -90)).toBe(true);
  });

  // C14: polar2D（角向正/反向 sweep + 径向轴）、polar1D 与 custom 轴逐刻度切向
  it('polar2D（含反向 sweep 与径向轴）、polar1D 与 custom 轴支持 tickLabels.orientation: axis 逐刻度切向', () => {
    const polarForward = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r', startAngle: 0, endAngle: 360 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 90, 180] },
          tickLabels: { orientation: 'axis', layout: false },
        },
        {
          type: 'axis',
          dimension: 'y',
          ticks: { values: [0, 5, 10] },
          tickLabels: { orientation: 'axis', layout: false },
        },
      ],
    });
    const polarAxes = axisScopesOf(
      expandOf(polarForward, {
        d: [
          { a: 0, r: 0 },
          { a: 180, r: 10 },
        ],
      }),
    );
    const angularLabels = textNodesOf(polarAxes[0]);
    // 正向 sweep：0° 处切向 (0, 1) -> 90°；90° 处切向 (-1, 0) -> 180°；180° 处切向 (0, -1) -> -90°
    expect(normalizeAngleDiff(angularLabels[0].rotate ?? 0, 90)).toBeLessThan(1e-4);
    expect(normalizeAngleDiff(angularLabels[1].rotate ?? 0, 180)).toBeLessThan(1e-4);
    expect(normalizeAngleDiff(angularLabels[2].rotate ?? 0, -90)).toBeLessThan(1e-4);

    // 径向轴在非零 startAngle = 45° 下沿 45° 方向（区分于默认 0°）
    const polarSlantedRadial = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r', startAngle: 45, endAngle: 405 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          dimension: 'y',
          ticks: { values: [0, 5, 10] },
          tickLabels: { orientation: 'axis', layout: false },
          title: { text: 'Radial', orientation: 'vertical' },
        },
      ],
    });
    const slantedRadialNodes = textNodesOf(
      axisScopesOf(
        expandOf(polarSlantedRadial, {
          d: [
            { a: 0, r: 0 },
            { a: 180, r: 10 },
          ],
        }),
      )[0],
    );
    const slantedRadialTitle = slantedRadialNodes.find(node => node.text === 'Radial');
    const slantedRadialLabels = slantedRadialNodes.filter(node => node.text !== 'Radial');
    expect(slantedRadialLabels.every(node => normalizeAngleDiff(node.rotate ?? 0, 45) < 1e-4)).toBe(true);
    expect(slantedRadialTitle?.rotate).toBe(-90);

    // 反向 sweep (startAngle = 360, endAngle = 0)：切向反向
    const polarReversed = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'a', domain: [0, 360] },
        { type: 'linear', name: 'r', domain: [0, 10] },
      ],
      coordinate: { type: 'polar2D', angle: 'a', radius: 'r', startAngle: 360, endAngle: 0 },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
        },
      ],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 90] },
          tickLabels: { orientation: 'axis', layout: false },
        },
      ],
    });
    const revLabels = textNodesOf(axisScopesOf(expandOf(polarReversed, { d: [{ a: 0, r: 10 }] }))[0]);
    // 反向 sweep：value=0 -> 360° 切向 (0, -1) -> -90°；value=90 -> 270° 切向 (-1, 0) -> 180°
    expect(normalizeAngleDiff(revLabels[0].rotate ?? 0, -90)).toBeLessThan(1e-4);
    expect(normalizeAngleDiff(revLabels[1].rotate ?? 0, 180)).toBeLessThan(1e-4);

    // polar1D orientation: 'vertical'
    const polar1DSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'a', domain: [0, 360] }],
      coordinate: { type: 'polar1D', angle: 'a' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'a' } } } }],
      guides: [
        { type: 'axis', dimension: 'x', ticks: { values: [0, 120, 240] }, tickLabels: { orientation: 'vertical' } },
      ],
    });
    const p1dLabels = textNodesOf(axisScopesOf(expandOf(polar1DSpec, { d: [{ a: 0 }, { a: 240 }] }))[0]);
    expect(p1dLabels.every(node => node.rotate === -90)).toBe(true);

    // custom 曲线轴 orientation: 'axis' 按逐刻度切向旋转
    const arcCoord = defineCoordinate({
      type: 'arc1d',
      schema: strictObject({ type: literal('arc1d') }),
      roles: ['x'],
      resolve: (_coord, ctx) => {
        const scale = ctx.buildPositionScale({ type: 'linear', name: 'x', domain: [0, 1] }, [0, 1], [0, Math.PI / 2]);
        const frame = createCoordinateFrame(
          'arc1d',
          ['x'],
          values => {
            const t = scale.coordinate(values[0]);
            return [100 + 100 * Math.cos(t), 100 + 100 * Math.sin(t)];
          },
          {
            roleScales: { x: scale },
            mapRoles: values => [scale.coordinate(values[0])],
            projectMappedRoles: values => [100 + 100 * Math.cos(values[0]), 100 + 100 * Math.sin(values[0])],
            tangentAt: (_role, mapped) => [-Math.sin(mapped[0]), Math.cos(mapped[0])],
          },
        );
        const axisLayers = ctx.axisGuides.flatMap(guide => {
          const lowered = ctx.lowerCustomAxis(frame, guide, ctx.fontSize, ctx.provenance);
          return lowered.axisLayer ? [lowered.axisLayer] : [];
        });
        return {
          frame,
          plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
          gridLayers: [],
          axisLayers,
        };
      },
    });
    const customSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [],
      coordinate: { type: 'arc1d' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'v' } } } }],
      guides: [
        { type: 'axis', dimension: 'x', ticks: { values: [0, 1] }, tickLabels: { orientation: 'axis', layout: false } },
      ],
    });
    const customLabels = textNodesOf(
      axisScopesOf(expandOf(customSpec, { d: [{ v: 0 }, { v: 1 }] }, { definitions: { coordinates: [arcCoord] } }))[0],
    );
    expect(normalizeAngleDiff(customLabels[0].rotate ?? 0, 90)).toBeLessThan(1e-4);
    expect(normalizeAngleDiff(customLabels[1].rotate ?? 0, 180)).toBeLessThan(1e-4);
  });

  // C15: title.orientation: 'vertical' 与 cartesian1D 下省略/'auto' 连续水平
  it('title.orientation 支持 vertical(-90°)，且 cartesian1D 省略/auto 在全角度连续保持屏幕水平', () => {
    const titleRotateOf = (spec: IRPlot, data: Array<Record<string, unknown>>): number | undefined => {
      const nodes = textNodesOf(axisScopesOf(expandOf(spec, { d: data }))[0]);
      const titleNode = nodes.find(node => node.text === 'Title');
      expect(titleNode).toBeDefined();
      return titleNode?.rotate;
    };

    // cartesian1D 省略 / auto 在 0° / -90° / 30° 均保持水平（rotate 为 undefined 或 0）
    for (const direction of [0, -90, 30] as const) {
      for (const title of ['Title', { text: 'Title', orientation: 'auto' as const }]) {
        const spec = PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
          coordinate: { type: 'cartesian1D', x: 'xs', direction },
          marks: [
            { type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } },
          ],
          guides: [{ type: 'axis', dimension: 'x', ticks: { values: [0, 10] }, title }],
        });
        expect(titleRotateOf(spec, [{ v: 0 }, { v: 10 }]) ?? 0).toBe(0);
      }

      const verticalSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
        coordinate: { type: 'cartesian1D', x: 'xs', direction },
        marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            ticks: { values: [0, 10] },
            title: { text: 'Title', orientation: 'vertical' },
          },
        ],
      });
      expect(titleRotateOf(verticalSpec, [{ v: 0 }, { v: 10 }])).toBe(-90);
    }

    // cartesian1D 30° 下 title.orientation: 'axis' -> 30°, 'horizontal' -> 0°
    const axisTitle30Spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [
        { type: 'axis', dimension: 'x', ticks: { values: [0, 10] }, title: { text: 'Title', orientation: 'axis' } },
      ],
    });
    expect(titleRotateOf(axisTitle30Spec, [{ v: 0 }, { v: 10 }])).toBeCloseTo(30, 5);

    const horizTitle30Spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'xs', domain: [0, 10] }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 30 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'v' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          ticks: { values: [0, 10] },
          title: { text: 'Title', orientation: 'horizontal' },
        },
      ],
    });
    expect(titleRotateOf(horizTitle30Spec, [{ v: 0 }, { v: 10 }]) ?? 0).toBe(0);

    // cartesian1D 显式启用 layout.rotate 自动旋转时，旋转后标签沿法向自动外移而不压住刻度线
    const autoRotate1DSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'band', name: 'xs' }],
      coordinate: { type: 'cartesian1D', x: 'xs', direction: 0 },
      marks: [{ type: 'point', properties: { autoPadding: false }, encodings: { position: { x: { field: 'cat' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          tickLabels: { layout: { rotate: { angles: [0, -90] }, hide: false, bounds: false } },
        },
      ],
    });
    const autoRotRows = Array.from({ length: 6 }, (_, i) => ({ cat: `LongLabel_${i}` }));
    const autoRotRoot = expandOf(autoRotate1DSpec, { d: autoRotRows }, { layout: { width: 220, height: 180 } });
    const autoRotPoints = ((autoRotRoot.children[0] as IRScope).children as Array<IRNode>).map(
      n => n.position as [number, number],
    );
    const autoRotLabels = textNodesOf(axisScopesOf(autoRotRoot)[0]);
    expect(autoRotLabels.every(n => n.rotate === -90)).toBe(true);
    const sampleLabel = autoRotLabels[0];
    const sampleSize = measureLabel(nodeTextMeasurementOf(sampleLabel, 11)!);
    // 旋转 -90° 后高度变为 sampleSize.width，法向距离应为 tickLength(4) + gap(6) + sampleSize.width / 2
    expect((sampleLabel.position as [number, number])[1] - autoRotPoints[0][1]).toBeCloseTo(
      4 + 6 + sampleSize.width / 2,
      4,
    );

    // cartesian2D x 轴标题 orientation: 'vertical' -> -90°
    const spec2D = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'xs', domain: [0, 10] },
        { type: 'linear', name: 'ys', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [{ type: 'axis', dimension: 'x', title: { text: 'Title', orientation: 'vertical' } }],
    });
    expect(
      titleRotateOf(spec2D, [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toBe(-90);
  });

  // C16: 显式 rotate 优先于 orientation、显式 orientation 抑制 layout.rotate 自动旋转、主题字符串简写继承
  it('显式 rotate 优先于 orientation，显式 orientation 抑制自动旋转且字符串标题继承主题 orientation', () => {
    const denseCategories = Array.from({ length: 12 }, (_, i) => ({
      cat: `VeryLongCategory_${i}`,
      val: i + 1,
    }));

    // 1. 显式 rotate 优先于 orientation
    const explicitRotateSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'xs' },
        { type: 'linear', name: 'ys', domain: [0, 12] },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
      guides: [
        {
          type: 'axis',
          dimension: 'x',
          tickLabels: { orientation: 'vertical', rotate: 15 },
          title: { text: 'Title', orientation: 'vertical', rotate: 25 },
        },
      ],
    });
    const explicitNodes = textNodesOf(axisScopesOf(expandOf(explicitRotateSpec, { d: denseCategories }))[0]);
    const explicitTitle = explicitNodes.find(n => n.text === 'Title');
    const explicitTicks = explicitNodes.filter(n => n.text !== 'Title');
    expect(explicitTicks.every(n => n.rotate === 15)).toBe(true);
    expect(explicitTitle?.rotate).toBe(25);

    // 2. 拥挤 cartesian-x 显式配 orientation: 'horizontal' 必须保持 0° 不触发自动斜转
    const fixedHorizSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'xs' },
        { type: 'linear', name: 'ys', domain: [0, 12] },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } } }],
      guides: [{ type: 'axis', dimension: 'x', tickLabels: { orientation: 'horizontal' } }],
    });
    const fixedHorizTicks = textNodesOf(axisScopesOf(expandOf(fixedHorizSpec, { d: denseCategories }))[0]);
    expect(fixedHorizTicks.length).toBeGreaterThan(0);
    expect(fixedHorizTicks.every(n => (n.rotate ?? 0) === 0)).toBe(true);

    // 3. 字符串简写 title: 'Title' 继承主题 defaultPlot.axis.title.orientation
    const inheritedTitleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'xs', domain: [0, 10] },
        { type: 'linear', name: 'ys', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'xs', y: 'ys' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      guides: [{ type: 'axis', dimension: 'x', title: 'Title' }],
      defaultPlot: { axis: { title: { orientation: 'vertical' } } },
    });
    const inheritedNodes = textNodesOf(
      axisScopesOf(
        expandOf(inheritedTitleSpec, {
          d: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
          ],
        }),
      )[0],
    );
    expect(inheritedNodes.find(n => n.text === 'Title')?.rotate).toBe(-90);
  });
});
