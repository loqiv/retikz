import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import { AxisGridSchema, AxisGuideSchema, AxisTicksSchema, LegendGuideSchema } from '../../src/schemas/guide';
import { PlotSchema } from '../../src/schemas/plot';

describe('GuideSchema 自定义校验契约', () => {
  it('轴线空箭头对象或双端均关闭被拒绝', () => {
    expect(AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', line: { arrow: {} } }).success).toBe(false);
    expect(
      AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', line: { arrow: { negative: false, positive: false } } })
        .success,
    ).toBe(false);
  });

  it('轴标题拒绝空的 shift 偏移对象', () => {
    expect(AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', title: { text: 'x', shift: {} } }).success).toBe(
      false,
    );
  });

  it('轴交叉策略仅在 label 为 corner 时允许 corner 字段', () => {
    const valid = {
      type: 'axis',
      dimension: 'x',
      crossing: { value: 0, tick: 'hide', label: 'corner', corner: 'bottom-left' },
    };
    expect(AxisGuideSchema.parse(valid)).toEqual(valid);

    for (const crossing of [
      { label: 'hide', corner: 'bottom-left' },
      { tick: 'hide', corner: 'bottom-left' },
    ]) {
      const result = AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', crossing });
      expect(result.success).toBe(false);
    }
  });

  it('刻度配置拒绝空的 sample 密度以及 mark 与 length 冲突', () => {
    expect(
      AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', ticks: { density: { kind: 'sample' } } }).success,
    ).toBe(false);
    expect(
      AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', ticks: { mark: { kind: 'line' }, length: 4 } }).success,
    ).toBe(false);
  });

  it('图例空标题与缺失颜色源的复合符号被拒绝', () => {
    const result = LegendGuideSchema.safeParse({ type: 'legend', channel: 'color', title: '' });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.some(issue => issue.message.includes('legend title'))).toBe(true);
    }

    const noSourceSymbol = LegendGuideSchema.safeParse({
      type: 'legend',
      channel: 'color',
      symbols: [{ kind: 'point' }],
    });

    expect(noSourceSymbol.success).toBe(false);

    if (!noSourceSymbol.success) {
      expect(noSourceSymbol.error.issues.some(issue => /paint or scale/i.test(issue.message))).toBe(true);
    }
  });

  it('AxisGridSchema 校验 selected 与 select 互依赖，拒绝空次网格 ticks 与纯空白标题，并保持 strictObject', () => {
    expect(AxisGridSchema.safeParse({ select: { view: 'v1' } }).success).toBe(false);
    expect(AxisGridSchema.safeParse({ applyTo: 'selected' }).success).toBe(false);
    expect(AxisGridSchema.safeParse({ applyTo: 'selected', select: { view: 'v1' } }).success).toBe(true);
    expect(AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', grid: { minor: { ticks: {} } } }).success).toBe(
      false,
    );
    expect(AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', title: { text: '   ' } }).success).toBe(false);
    expect(LegendGuideSchema.safeParse({ type: 'legend', channel: 'color', title: '   ' }).success).toBe(false);
    expect(AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', unknownKey: true }).success).toBe(false);
    expect(LegendGuideSchema.safeParse({ type: 'legend', channel: 'color', unknownKey: true }).success).toBe(false);
  });

  it('PlotSchema、AxisGridSchema 与 AxisTicksSchema 在 JSON Schema 中结构化表达互斥变体', () => {
    const plotJson = toJSONSchema(PlotSchema, { io: 'input' }) as {
      anyOf?: Array<{ required?: Array<string> }>;
    };
    expect(plotJson.anyOf).toHaveLength(2);
    expect(plotJson.anyOf?.map(branch => branch.required)).toEqual([
      expect.arrayContaining(['coordinate']),
      expect.arrayContaining(['view']),
    ]);

    const gridJson = toJSONSchema(AxisGridSchema, { io: 'input' }) as {
      anyOf?: Array<{ properties?: Record<string, unknown>; required?: Array<string> }>;
    };
    expect(gridJson.anyOf).toHaveLength(2);
    expect(gridJson.anyOf?.[0]?.properties).not.toHaveProperty('select');
    expect(gridJson.anyOf?.[1]?.required).toEqual(expect.arrayContaining(['applyTo', 'select']));

    const ticksJson = toJSONSchema(AxisTicksSchema, { io: 'input' }) as {
      anyOf?: Array<{ properties?: Record<string, unknown>; required?: Array<string> }>;
    };
    expect(ticksJson.anyOf).toHaveLength(2);
    expect(ticksJson.anyOf?.[0]?.properties).not.toHaveProperty('mark');
    expect(ticksJson.anyOf?.[1]?.required).toEqual(expect.arrayContaining(['mark']));
    expect(ticksJson.anyOf?.[1]?.properties).not.toHaveProperty('length');
    expect(ticksJson.anyOf?.[1]?.properties).not.toHaveProperty('line');
  });
});
