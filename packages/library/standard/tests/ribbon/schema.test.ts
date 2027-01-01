import { describe, expect, expectTypeOf, it } from 'vitest';
import { toJSONSchema } from 'zod';

import { createRibbon, RibbonCapSchema, ribbonDefinition, RibbonLabelSchema, RibbonSchema } from '../../src/ribbon';
import type { InputRibbonConfig, IRRibbonLabel } from '../../src/ribbon';

const minimal = createRibbon({
  start: [0, 0],
  end: [200, 0],
});

describe('RB-01 流带持久化与静态契约', () => {
  it('标签数组非空遵守静态与运行时约束', () => {
    expectTypeOf<[]>().not.toExtend<InputRibbonConfig['label']>();
    expect(RibbonSchema.safeParse({ ...minimal, label: [] }).success).toBe(false);
  });

  it('注册定义保留流带输入类型，不能从外部构造私有布局参数', () => {
    expectTypeOf<Parameters<typeof ribbonDefinition.layout>[0]>().toBeNever();
    expectTypeOf(ribbonDefinition.schema).toExtend<typeof RibbonSchema>();
    expect(ribbonDefinition.schema).toBe(RibbonSchema);
  });

  it('工厂保留稀疏输入，解析时展开默认宽度 24 与静态默认值', () => {
    expect(minimal).toEqual({
      namespace: 'standard',
      type: 'ribbon',
      start: [0, 0],
      end: [200, 0],
    });
    expect(RibbonSchema.parse(minimal)).toEqual({
      ...minimal,
      curve: 's-curve',
      width: 24,
      align: 'center',
      crossSection: 'normal',
      strokeSides: 'all',
    });
    expect(RibbonSchema.parse({ ...minimal, width: {} })).toMatchObject({
      width: { value: 24, interpolation: 'smooth' },
    });
    expect(RibbonSchema.parse({ ...minimal, start: { position: [0, 0] }, end: { position: [200, 0] } })).toMatchObject({
      start: { position: [0, 0], direction: 'auto', cap: 'flat' },
      end: { position: [200, 0], direction: 'auto', cap: 'flat' },
    });
  });

  it('混合入段、变宽断面、富文本与宿主属性经 JSON 往返后仍保留原始语义', () => {
    const source = createRibbon({
      id: 'flow',
      key: 'first',
      class: 'highlight',
      zIndex: 2,
      meta: { row: 3 },
      rotate: 12,
      scale: { x: 2, y: 1 },
      start: {
        position: [0, 0],
        tangent: 0,
        width: 20,
        direction: [0, 1],
        cap: { kind: 'arc', radius: 20, bend: 'inward', sweep: 'long' },
      },
      via: [
        { position: [40, 0], curve: 'line' },
        { position: [100, 60], curve: 'arc', tension: 1 },
      ],
      end: {
        position: [200, 80],
        width: 30,
        tangent: [1, 0],
        direction: 90,
        cap: { kind: 'arrow', tip: 'extend', length: 8, wing: 24 },
        curve: 's-curve',
        tension: 0.4,
      },
      curve: 'chord',
      focus: [100, 40],
      tension: 0.6,
      width: {
        value: 16,
        interpolation: 'linear',
        stops: [
          { offset: 0.25, width: 0 },
          { offset: 0.75, width: 8 },
        ],
      },
      align: 'right',
      crossSection: 'section',
      label: [
        { text: ['A', { text: 'B', fill: 'red' }], position: 0, rotate: 'tangent', keepUpright: false },
        { text: '侧', position: { segment: 1, offset: 0 }, placement: 'outside', side: 'right', distance: 0 },
        { text: '尾', position: 'end', placement: 'inside', distance: 2, textColor: 'blue', rotate: 30 },
      ],
      style: { fill: '#237aff', stroke: 'navy', strokeWidth: 2 },
      strokeSides: 'edges',
    });
    const parsed = RibbonSchema.parse(JSON.parse(JSON.stringify(source)));
    expect(parsed).toMatchObject(source);
    expect(RibbonSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    expect(RibbonSchema.parse({ ...minimal, strokeSides: 'caps' }).strokeSides).toBe('caps');
  });

  it('JSON Schema 保留必填起止点、默认宽度与三个封闭标签分支', () => {
    expect(toJSONSchema(RibbonSchema)).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: expect.arrayContaining(['start', 'end']),
      properties: {
        width: { default: 24 },
        via: { type: 'array', items: expect.any(Object) },
        label: {
          anyOf: [
            {
              anyOf: [
                {
                  additionalProperties: false,
                  properties: { placement: { const: 'inside' } },
                },
                {
                  additionalProperties: false,
                  properties: { placement: { const: 'outside' }, side: expect.anything() },
                },
                { additionalProperties: false, properties: { position: { enum: ['start', 'end'] } } },
              ],
            },
            { type: 'array', minItems: 1, prefixItems: [expect.anything()], items: expect.any(Object) },
          ],
        },
      },
    });
  });
});

describe('RB-02 端点与中间关键点约束', () => {
  it('起止点必填，圆弧只能用于中间点或终点入段', () => {
    expect(RibbonSchema.safeParse({ namespace: 'standard', type: 'ribbon', end: [200, 0] }).success).toBe(false);
    expect(RibbonSchema.safeParse({ namespace: 'standard', type: 'ribbon', start: [0, 0] }).success).toBe(false);
    expect(RibbonSchema.safeParse({ ...minimal, curve: 'arc' }).success).toBe(false);
    expect(RibbonSchema.safeParse({ ...minimal, end: { position: [200, 0], curve: 'arc' } }).success).toBe(true);
    expect(RibbonSchema.safeParse({ ...minimal, via: [] }).success).toBe(true);
  });

  it.each([{ curve: 'line' }, { tension: 1 }])('起点拒绝入段配置 %j，诊断定位到起点和多余键', fields => {
    const result = RibbonSchema.safeParse({ ...minimal, start: { position: [0, 0], ...fields } });
    const issue = result.error?.issues[0];
    expect(issue?.path).toEqual(['start']);
    const causes = issue?.code === 'invalid_union' ? issue.errors.flat() : [issue];
    expect(causes).toContainEqual(expect.objectContaining({ code: 'unrecognized_keys', keys: Object.keys(fields) }));
  });

  it.each([{ direction: 'vertical' }, { cap: 'round' }])('中间经由点拒绝端面配置 %j', fields => {
    const result = RibbonSchema.safeParse({ ...minimal, via: [{ position: [100, 0], ...fields }] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['via', 0]);
  });

  it('切线和端面朝向接受零度与垂直向量，拒绝零向量', () => {
    for (const direction of [0, [0, -2], [0, 0]]) {
      const result = RibbonSchema.safeParse({
        ...minimal,
        start: { position: [0, 0], tangent: direction },
        end: { position: [200, 0], direction },
      });
      if (!result.success) expect(result.error.issues.map(issue => issue.path)).toEqual([['start'], ['end']]);
      expect(result.success).toBe(!Array.isArray(direction) || direction[1] !== 0);
    }
  });
});

describe('RB-03 三种标签锚定方式互斥', () => {
  it('单对象与数组应用相同的分支默认值，每个标签只匹配一个分支', () => {
    const labels: Array<IRRibbonLabel> = [
      { text: '中' },
      { text: '外', placement: 'outside', position: { segment: 0 } },
      { text: '端', position: 'start' },
    ];
    const parsed = labels.map(label => {
      expect(RibbonLabelSchema.options.filter(branch => branch.safeParse(label).success)).toHaveLength(1);
      return RibbonSchema.parse({ ...minimal, label }).label;
    });
    expect(parsed).toMatchObject([
      { position: 0.5, placement: 'inside', align: 'middle', rotate: 'none', keepUpright: true },
      { position: { segment: 0, offset: 0.5 }, placement: 'outside', side: 'left', distance: 6 },
      { position: 'start', placement: 'outside', distance: 6 },
    ]);
    expect(RibbonSchema.parse({ ...minimal, label: labels }).label).toEqual(parsed);
  });

  it.each([
    { side: 'left' },
    { placement: 'inside', distance: 0 },
    { position: 'start', side: 'right' },
    { position: 'end', placement: 'outside', side: 'left' },
    { position: { segment: -1 } },
    { position: { segment: 0, offset: 1.1 } },
  ])('拒绝越界或跨分支字段 %j', fields => {
    expect(RibbonSchema.safeParse({ ...minimal, label: { text: '错误', ...fields } }).success).toBe(false);
  });
});

describe('RB-04 断面参数互斥', () => {
  it.each([
    'arc',
    { kind: 'arc' },
    { kind: 'arc', center: [0, 0], bulge: 3 },
    { kind: 'arc', center: [0, 0], radius: 15 },
    { kind: 'arc', bulge: -4, radius: 15 },
    { kind: 'arc', bulge: 4, sweep: 'short' },
    { kind: 'round', length: 4 },
    { kind: 'flat', radius: 10 },
  ])('拒绝缺少定位依据或混用参数的断面 %j', cap => {
    expect(RibbonCapSchema.safeParse(cap).success).toBe(false);
  });
});

describe('RB-05 宽度停靠点', () => {
  it('允许首尾停靠点覆盖默认宽度并保留零宽', () => {
    const stops = [
      { offset: 0, width: 0 },
      { offset: 1, width: 32 },
    ];
    expect(RibbonSchema.parse({ ...minimal, width: { stops } }).width).toEqual({
      value: 24,
      stops,
      interpolation: 'smooth',
    });
  });
  it.each([
    [-0.1, 0],
    [1.1, 1],
    [0.5, 1],
    [0.4, 1],
  ])('偏移 %s 越界或未递增时指向第 %i 项', (offset, index) => {
    const stops = [
      { offset: 0.5, width: 6 },
      { offset, width: 12 },
    ];
    if (index === 0) stops.shift();
    const result = RibbonSchema.safeParse({ ...minimal, width: { stops } });
    expect(result.error?.issues[0]?.path).toEqual(['width', 'stops', index, 'offset']);
  });
});
