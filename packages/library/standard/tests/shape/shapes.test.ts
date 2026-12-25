import { resolveCoreProviderDependencies } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import {
  arcDefinition,
  arcProvider,
  ArcSchema,
  circleDefinition,
  circleProvider,
  CircleSchema,
  createArc,
  createCircle,
  createEllipse,
  createPolygon,
  createRectangle,
  createSector,
  createStar,
  ellipseDefinition,
  ellipseProvider,
  EllipseSchema,
  lowerArc,
  lowerCircle,
  lowerEllipse,
  lowerPolygon,
  lowerRectangle,
  lowerSector,
  lowerStar,
  polygonDefinition,
  polygonProvider,
  PolygonSchema,
  rectangleDefinition,
  rectangleProvider,
  RectangleSchema,
  sectorDefinition,
  sectorProvider,
  SectorSchema,
  starDefinition,
  starProvider,
  StarSchema,
} from '../../src/shape';
import { compileTestResult } from '../helpers/compilation';

describe('Standard 形状下沉与编译契约', () => {
  it('Rectangle 覆盖中心宽高、正方形、对角点、左上角加宽高与圆角落点', () => {
    const rounded = lowerRectangle(createRectangle({ center: [0, 0], width: 40, height: 20, cornerRadius: 4 }));
    expect(rounded).not.toHaveProperty('cornerRadius');
    expect(rounded.children.at(-1)).toMatchObject({ kind: 'rectangle', cornerRadius: 4 });

    expect(lowerRectangle(createRectangle({ center: [10, 20], width: 8, height: 6 })).children.at(-1)).toMatchObject({
      from: [6, 17],
      to: [14, 23],
    });
    expect(lowerRectangle(createRectangle({ center: [10, 20], side: 10 })).children.at(-1)).toMatchObject({
      from: [5, 15],
      to: [15, 25],
    });
    expect(lowerRectangle(createRectangle({ corner1: { id: 'p1' }, corner2: { id: 'p2' } })).children).toEqual([
      { type: 'step', kind: 'move', to: { id: 'p1' } },
      { type: 'step', kind: 'rectangle', from: { id: 'p1' }, to: { id: 'p2' } },
    ]);
    expect(lowerRectangle(createRectangle({ corner1: [2, 3], width: 10, height: 6 })).children).toEqual([
      { type: 'step', kind: 'move', to: [2, 3] },
      { type: 'step', kind: 'rectangle', from: [2, 3], to: [12, 9] },
    ]);
  });

  it('Ellipse 覆盖直径、半轴、包围盒及带角度闭合弧段分支', () => {
    expect(lowerEllipse(createEllipse({ center: { id: 'origin' }, diameterX: 40, diameterY: 20 })).children).toEqual([
      { type: 'step', kind: 'move', to: { id: 'origin' } },
      { type: 'step', kind: 'ellipsePath', radius: { x: 20, y: 10 } },
    ]);
    expect(lowerEllipse(createEllipse({ center: [5, 6], radius: { x: 12, y: 8 } })).children).toEqual([
      { type: 'step', kind: 'move', to: [5, 6] },
      { type: 'step', kind: 'ellipsePath', radius: { x: 12, y: 8 } },
    ]);
    expect(
      lowerEllipse(createEllipse({ box: { x: 0, y: 0, width: 40, height: 20 }, startAngle: 0, sweepAngle: 90 }))
        .children,
    ).toEqual([
      { type: 'step', kind: 'move', to: [20, 10] },
      { type: 'step', kind: 'ellipsePath', radius: { x: 20, y: 10 }, startAngle: 0, endAngle: 90, closed: 'chord' },
    ]);
    expect(
      lowerEllipse(
        createEllipse({ center: [0, 0], radius: { x: 10, y: 5 }, startAngle: 0, endAngle: 180, closed: 'sector' }),
      ).children[1],
    ).toMatchObject({ closed: 'sector' });
  });

  it('Polygon 与 Star 烘焙方向角且支持 sideLength、innerRadius 与 innerRatio', () => {
    const polygon = lowerPolygon(createPolygon({ center: [0, 0], radius: 10, sides: 4, rotate: 0 }));
    expect(polygon).not.toHaveProperty('rotate');
    expect(polygon.children[0]).toMatchObject({ to: [10, 0] });
    expect(polygon.children.at(-1)).toMatchObject({ kind: 'cycle' });

    // 正方形边长 10 => 外接圆半径 10 / (2 * sin(pi/4)) = 5 * sqrt(2)；默认 rotate = -90° 顶在正上方
    const bySide = lowerPolygon(createPolygon({ center: [0, 0], sideLength: 10, sides: 4 }));
    const topVertex = bySide.children[0];
    expect(topVertex.kind).toBe('move');
    if (topVertex.kind === 'move' && Array.isArray(topVertex.to)) {
      expect(topVertex.to[0]).toBeCloseTo(0);
      expect(topVertex.to[1]).toBeCloseTo(-5 * Math.SQRT2);
    }

    const star = lowerStar(createStar({ center: [0, 0], outerRadius: 10, innerRatio: 0.4, points: 5, rotate: 0 }));
    expect(star.children).toHaveLength(11);
    expect(star).not.toHaveProperty('rotate');
    const firstInner = star.children[1];
    expect(firstInner.kind).toBe('line');
    if (firstInner.kind === 'line' && Array.isArray(firstInner.to)) {
      expect(Math.hypot(firstInner.to[0], firstInner.to[1])).toBeCloseTo(4);
    }

    const explicitInner = lowerStar(
      createStar({ center: [0, 0], outerRadius: 10, innerRadius: 3, points: 4, rotate: 0 }),
    );
    expect(explicitInner.children[1]).toMatchObject({
      kind: 'line',
      to: [expect.closeTo(3 * Math.SQRT1_2), expect.closeTo(3 * Math.SQRT1_2)],
    });
  });

  it('Arc 覆盖开放圆弧、chord/sector 闭合及椭圆弧，标签附着在弧段步骤上', () => {
    const openArc = lowerArc(
      createArc({ center: [0, 0], radius: 10, startAngle: 30, sweepAngle: -90, label: { text: 'arc' } }),
    );
    expect(openArc).not.toHaveProperty('label');
    expect(openArc.children[1]).toMatchObject({ kind: 'arc', startAngle: 30, endAngle: -60, label: { text: 'arc' } });

    const chordCircle = lowerArc(
      createArc({ center: [0, 0], radius: 10, startAngle: 0, endAngle: 90, closed: 'chord', label: { text: 'c' } }),
    );
    expect(chordCircle.children[1]).toMatchObject({
      kind: 'circlePath',
      radius: 10,
      startAngle: 0,
      endAngle: 90,
      closed: 'chord',
      label: { text: 'c' },
    });

    const sectorEllipse = lowerArc(
      createArc({ center: [0, 0], radius: { x: 20, y: 10 }, startAngle: 0, endAngle: 120, closed: 'sector' }),
    );
    expect(sectorEllipse.children[1]).toMatchObject({
      kind: 'ellipsePath',
      radius: { x: 20, y: 10 },
      startAngle: 0,
      endAngle: 120,
      closed: 'sector',
    });
  });

  it('Sector 覆盖环形反转内弧、零内径实心圆形与实心椭圆扇区', () => {
    const ring = lowerSector(
      createSector({
        center: [0, 0],
        radius: 20,
        innerRadius: 10,
        startAngle: 0,
        endAngle: 90,
        label: { text: 'outer' },
      }),
    );
    expect(ring.children[1]).toMatchObject({ kind: 'arc', startAngle: 0, endAngle: 90, label: { text: 'outer' } });
    expect(ring.children[3]).toMatchObject({ kind: 'arc', startAngle: 90, endAngle: 0 });
    expect(ring.children[3]).not.toHaveProperty('label');
    expect(ring.children[4]).toMatchObject({ kind: 'line', to: [20, 0] });

    expect(
      lowerSector(createSector({ center: { id: 'origin' }, radius: 20, innerRadius: 0, startAngle: 0, endAngle: 90 }))
        .children[1],
    ).toMatchObject({ kind: 'circlePath', closed: 'sector' });

    expect(
      lowerSector(createSector({ center: [0, 0], radius: { x: 20, y: 10 }, startAngle: 0, endAngle: 90 })).children[1],
    ).toMatchObject({ kind: 'ellipsePath', radius: { x: 20, y: 10 }, closed: 'sector' });
  });

  it('全部 7 个形状通过 Provider 与 Core 编译结果与手写 lower* 路径完全等价', () => {
    const providers = [
      circleProvider,
      ellipseProvider,
      rectangleProvider,
      polygonProvider,
      starProvider,
      arcProvider,
      sectorProvider,
    ];
    const resolved = resolveCoreProviderDependencies({
      contributions: [{ roots: providers.map(provider => provider.key), providers }],
    });
    expect(resolved.composites).toEqual([
      circleDefinition,
      ellipseDefinition,
      rectangleDefinition,
      polygonDefinition,
      starDefinition,
      arcDefinition,
      sectorDefinition,
    ]);

    const pairs = [
      [createCircle({ id: 'c', center: [10, 20], radius: 30, style: { fill: 'red' } }), lowerCircle],
      [createEllipse({ id: 'e', center: [10, 20], radius: { x: 20, y: 10 }, style: { stroke: 'blue' } }), lowerEllipse],
      [createRectangle({ id: 'r', center: [0, 0], width: 20, height: 10, cornerRadius: 2 }), lowerRectangle],
      [createPolygon({ id: 'p', center: [0, 0], radius: 15, sides: 6 }), lowerPolygon],
      [createStar({ id: 'st', center: [0, 0], outerRadius: 16, innerRadius: 8, points: 5 }), lowerStar],
      [createArc({ id: 'a', center: [0, 0], radius: 12, startAngle: 0, endAngle: 90 }), lowerArc],
      [
        createSector({ id: 'sc', center: [0, 0], radius: 20, innerRadius: 8, startAngle: 0, endAngle: 90 }),
        lowerSector,
      ],
    ] as const;

    for (const [shape, lower] of pairs) {
      const actual = compileTestResult({ type: 'scene', version: 1, children: [shape] }, resolved);
      const expected = compileTestResult({ type: 'scene', version: 1, children: [lower(shape as never)] });
      expect(actual.scene).toEqual(expected.scene);
    }
  });

  it.each([
    [EllipseSchema, 'ellipse', { center: [0, 0], radius: { x: -1, y: 2 } }],
    [RectangleSchema, 'rectangle', { center: 'origin', width: 2, height: 3 }],
    [PolygonSchema, 'polygon', { center: [0, 0], sides: 2.5, radius: 10 }],
    [StarSchema, 'star', { center: [0, 0], outerRadius: 10, innerRadius: 11, points: 5 }],
    [ArcSchema, 'arc', { center: [0, 0], radius: 10, startAngle: 0 }],
    [
      SectorSchema,
      'sector',
      { center: [0, 0], radius: { x: 10, y: 10 }, innerRadius: { x: 0, y: 5 }, startAngle: 0, endAngle: 90 },
    ],
    [SectorSchema, 'sector', { center: { id: 'origin' }, radius: 10, innerRadius: 5, startAngle: 0, endAngle: 90 }],
  ])('拒绝跨字段非法 %s 几何输入', (schema, type, input) => {
    expect(schema.safeParse({ namespace: 'standard', type, ...input }).success).toBe(false);
  });
});

describe('Circle 专属几何与边界契约', () => {
  it('不修改源输入，解析直径、包围盒 fit、显式零半径与带符号扫描', () => {
    const circle = createCircle({ id: 'circle', center: [10, 20], radius: 30, meta: { source: 'author' } });
    expect(lowerCircle(circle)).toEqual({
      type: 'path',
      id: 'circle',
      meta: { source: 'author' },
      children: [
        { type: 'step', kind: 'move', to: [10, 20] },
        { type: 'step', kind: 'circlePath', radius: 30 },
      ],
    });

    const diameter = createCircle({ center: [0, 0], diameter: 20 });
    expect(lowerCircle(diameter).children[1]).toMatchObject({ kind: 'circlePath', radius: 10 });
    expect(diameter).not.toHaveProperty('radius');

    expect(
      lowerCircle(createCircle({ box: { x: 0, y: 0, width: 80, height: 40 }, fit: 'cover' })).children[1],
    ).toMatchObject({ radius: 40 });
    expect(lowerCircle(createCircle({ center: [0, 0], radius: 0 })).children[1]).toMatchObject({ radius: 0 });
    expect(
      lowerCircle(createCircle({ center: [0, 0], radius: 20, startAngle: 90, sweepAngle: -180 })).children[1],
    ).toMatchObject({ startAngle: 90, endAngle: -90, closed: 'chord' });
  });

  it.each([
    { center: [0, 0], radius: 20, diameter: 40 },
    { center: [0, 0], radius: 20, fit: 'cover' },
    { center: [0, 0], radius: 20, startAngle: 0 },
    { center: [0, 0], radius: 20, startAngle: 0, endAngle: 90, sweepAngle: 90 },
    { center: [0, 0], radius: 20, closed: 'sector' },
    { box: { x: 0, y: 0, width: 40, height: 20 }, inset: 10 },
  ])('拒绝 Circle 互斥或越界几何组合 %j', geometry => {
    expect(CircleSchema.safeParse({ namespace: 'standard', type: 'circle', ...geometry }).success).toBe(false);
  });

  it('拒绝跨字段非法几何输入时指向精确故障字段路径', () => {
    const missingEnd = CircleSchema.safeParse({
      namespace: 'standard',
      type: 'circle',
      center: [0, 0],
      radius: 20,
      startAngle: 0,
    });
    expect(missingEnd.success).toBe(false);
    if (!missingEnd.success) expect(missingEnd.error.issues[0]?.path).toEqual(['endAngle']);

    const redundantSweep = CircleSchema.safeParse({
      namespace: 'standard',
      type: 'circle',
      center: [0, 0],
      radius: 20,
      startAngle: 0,
      endAngle: 90,
      sweepAngle: 90,
    });
    expect(redundantSweep.success).toBe(false);
    if (!redundantSweep.success) expect(redundantSweep.error.issues[0]?.path).toEqual(['sweepAngle']);

    const bothAdjustments = CircleSchema.safeParse({
      namespace: 'standard',
      type: 'circle',
      box: { x: 0, y: 0, width: 40, height: 20 },
      inset: 2,
      outset: 2,
    });
    expect(bothAdjustments.success).toBe(false);
    if (!bothAdjustments.success) expect(bothAdjustments.error.issues.at(-1)?.path).toEqual(['outset']);

    const collapsedCorners = CircleSchema.safeParse({
      namespace: 'standard',
      type: 'circle',
      corner1: [10, 10],
      corner2: [10, 30],
    });
    expect(collapsedCorners.success).toBe(false);
    if (!collapsedCorners.success) expect(collapsedCorners.error.issues.at(-1)?.path).toEqual(['corner2']);
  });
});
