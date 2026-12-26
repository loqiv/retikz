import { describe, expect, it } from 'vitest';
import { literal, strictObject, string, union } from 'zod';

import type { IRAxisLineTarget, IRPosition, IRStep, IRTarget, PathStepTemplate } from '../../src';
import { createPathStepSchema, getPathStepSlots, mapPathStepToIR, StepSchema } from '../../src';

const CustomTargetSchema = strictObject({ kind: literal('custom-target'), key: string() });
const CustomControlSchema = strictObject({ kind: literal('custom-control'), key: string() });
const CustomAxisTargetSchema = strictObject({ kind: literal('custom-axis'), key: string() });

const CustomStepSchema = createPathStepSchema(CustomTargetSchema, CustomControlSchema, CustomAxisTargetSchema);

type CustomTarget = { kind: 'custom-target'; key: string };
type CustomControl = { kind: 'custom-control'; key: string };
type CustomAxisTarget = { kind: 'custom-axis'; key: string };

const mapCustomTarget = (value: CustomTarget, slot: string): IRTarget => ({ id: `${slot}:${value.key}` });
const mapCustomControl = (value: CustomControl, slot: string): IRPosition => [slot.length, value.key.length];
const mapCustomAxisTarget = (value: CustomAxisTarget, slot: 'to'): IRAxisLineTarget => ({
  id: `${slot}:${value.key}`,
});

describe('getPathStepSlots 与 mapPathStepToIR 行为契约', () => {
  it('T1: 无目标槽位步骤返回空槽位，映射补齐 type 且不写入多余 center 键', () => {
    const cycle = CustomStepSchema.parse({ kind: 'cycle' });
    const circle = CustomStepSchema.parse({ kind: 'circlePath', radius: 10, startAngle: 0, endAngle: 90 });
    const ellipse = CustomStepSchema.parse({ kind: 'ellipsePath', radius: { x: 8, y: 4 } });
    const arcNoCenter = CustomStepSchema.parse({ kind: 'arc', startAngle: 0, endAngle: 180, radius: 5 });

    expect(getPathStepSlots(cycle)).toEqual([]);
    expect(getPathStepSlots(circle)).toEqual([]);
    expect(getPathStepSlots(ellipse)).toEqual([]);
    expect(getPathStepSlots(arcNoCenter)).toEqual([]);

    const mappers = {
      target: mapCustomTarget,
      control: mapCustomControl,
      axisTarget: mapCustomAxisTarget,
    };

    expect(StepSchema.parse(mapPathStepToIR(cycle, mappers))).toEqual({ type: 'step', kind: 'cycle' });
    expect(StepSchema.parse(mapPathStepToIR(circle, mappers))).toEqual({
      type: 'step',
      kind: 'circlePath',
      radius: 10,
      startAngle: 0,
      endAngle: 90,
    });
    expect(StepSchema.parse(mapPathStepToIR(ellipse, mappers))).toEqual({
      type: 'step',
      kind: 'ellipsePath',
      radius: { x: 8, y: 4 },
    });

    const mappedArc = mapPathStepToIR({ ...arcNoCenter, center: undefined }, mappers);
    expect('center' in mappedArc).toBe(false);
    expect(StepSchema.parse(mappedArc)).toEqual({
      type: 'step',
      kind: 'arc',
      startAngle: 0,
      endAngle: 180,
      radius: 5,
    });

    const typedCycle: IRStep = { type: 'step', kind: 'cycle' };
    expect(
      mapPathStepToIR(typedCycle, {
        target: value => value,
        axisTarget: value => value,
      }),
    ).toBe(typedCycle);

    const typedArcNoCenter: IRStep = { type: 'step', kind: 'arc', startAngle: 0, endAngle: 90, radius: 5 };
    expect(
      mapPathStepToIR(typedArcNoCenter, {
        target: value => value,
        axisTarget: value => value,
      }),
    ).toBe(typedArcNoCenter);

    type NarrowUnion =
      | { kind: 'move'; to: CustomTarget }
      | { kind: 'arc'; startAngle: number; endAngle: number; radius: number };
    const narrowStep: NarrowUnion = { kind: 'arc', startAngle: 0, endAngle: 90, radius: 5 };
    expect(getPathStepSlots(narrowStep)).toEqual([]);
    expect(
      StepSchema.parse(
        mapPathStepToIR(narrowStep, {
          target: mapCustomTarget,
          axisTarget: (value: never): IRAxisLineTarget => value,
        }),
      ),
    ).toEqual({
      type: 'step',
      kind: 'arc',
      startAngle: 0,
      endAngle: 90,
      radius: 5,
    });
  });

  it('T2: 单目标步骤（move / line / 两段与三段 fold / bend）枚举单个 target 并保留几何与标签字段', () => {
    const target: CustomTarget = { kind: 'custom-target', key: 'p1' };
    const mappers = {
      target: mapCustomTarget,
      control: mapCustomControl,
      axisTarget: mapCustomAxisTarget,
    };

    const move = CustomStepSchema.parse({ kind: 'move', to: target });
    const line = CustomStepSchema.parse({ kind: 'line', to: target, label: { text: 'L' } });
    const twoLegFold = CustomStepSchema.parse({ kind: 'fold', via: '-|', to: target });
    const threeLegFold = CustomStepSchema.parse({ kind: 'fold', via: '-|-', fraction: 0.25, to: target });
    const bend = CustomStepSchema.parse({ kind: 'bend', to: target, bendDirection: 'left', bendAngle: 45 });

    for (const step of [move, line, twoLegFold, threeLegFold, bend]) {
      expect(getPathStepSlots(step)).toEqual([{ kind: 'target', slot: 'to', value: target }]);
    }

    expect(StepSchema.parse(mapPathStepToIR(move, mappers))).toEqual({
      type: 'step',
      kind: 'move',
      to: { id: 'to:p1' },
    });
    expect(StepSchema.parse(mapPathStepToIR(line, mappers))).toEqual({
      type: 'step',
      kind: 'line',
      to: { id: 'to:p1' },
      label: { text: 'L' },
    });
    expect(StepSchema.parse(mapPathStepToIR(twoLegFold, mappers))).toEqual({
      type: 'step',
      kind: 'fold',
      via: '-|',
      to: { id: 'to:p1' },
    });
    expect(StepSchema.parse(mapPathStepToIR(threeLegFold, mappers))).toEqual({
      type: 'step',
      kind: 'fold',
      via: '-|-',
      fraction: 0.25,
      to: { id: 'to:p1' },
    });
    expect(StepSchema.parse(mapPathStepToIR(bend, mappers))).toEqual({
      type: 'step',
      kind: 'bend',
      to: { id: 'to:p1' },
      bendDirection: 'left',
      bendAngle: 45,
    });
  });

  it('T3: 多目标与序列步骤（rectangle / smooth / 含 center 的 arc）保持顺序与附加字段', () => {
    const a: CustomTarget = { kind: 'custom-target', key: 'a' };
    const b: CustomTarget = { kind: 'custom-target', key: 'b' };
    const c: CustomTarget = { kind: 'custom-target', key: 'c' };
    const mappers = {
      target: mapCustomTarget,
      control: mapCustomControl,
      axisTarget: mapCustomAxisTarget,
    };

    const rect = CustomStepSchema.parse({ kind: 'rectangle', from: a, to: b, cornerRadius: 4 });
    const smooth = CustomStepSchema.parse({ kind: 'smooth', points: [a, b, c], tension: 0.8 });
    const arcWithCenter = CustomStepSchema.parse({
      kind: 'arc',
      startAngle: 0,
      endAngle: 90,
      radius: 12,
      center: c,
    });

    expect(getPathStepSlots(rect)).toEqual([
      { kind: 'target', slot: 'from', value: a },
      { kind: 'target', slot: 'to', value: b },
    ]);
    expect(getPathStepSlots(smooth)).toEqual([
      { kind: 'target', slot: 'points.0', value: a },
      { kind: 'target', slot: 'points.1', value: b },
      { kind: 'target', slot: 'points.2', value: c },
    ]);
    expect(getPathStepSlots(arcWithCenter)).toEqual([{ kind: 'target', slot: 'center', value: c }]);

    expect(StepSchema.parse(mapPathStepToIR(rect, mappers))).toEqual({
      type: 'step',
      kind: 'rectangle',
      from: { id: 'from:a' },
      to: { id: 'to:b' },
      cornerRadius: 4,
    });
    expect(StepSchema.parse(mapPathStepToIR(smooth, mappers))).toEqual({
      type: 'step',
      kind: 'smooth',
      points: [{ id: 'points.0:a' }, { id: 'points.1:b' }, { id: 'points.2:c' }],
      tension: 0.8,
    });
    expect(StepSchema.parse(mapPathStepToIR(arcWithCenter, mappers))).toEqual({
      type: 'step',
      kind: 'arc',
      startAngle: 0,
      endAngle: 90,
      radius: 12,
      center: { id: 'center:c' },
    });
  });

  it('T4: curve / cubic 按 target 与 control 分类枚举，并在 TControl 已为 IRPosition 时允许省略 control 映射', () => {
    const to: CustomTarget = { kind: 'custom-target', key: 'end' };
    const ctrl1: CustomControl = { kind: 'custom-control', key: 'c1' };
    const ctrl2: CustomControl = { kind: 'custom-control', key: 'ctrl2' };
    const mappers = {
      target: mapCustomTarget,
      control: mapCustomControl,
      axisTarget: mapCustomAxisTarget,
    };

    const curve = CustomStepSchema.parse({ kind: 'curve', to, control: ctrl1 });
    const cubic = CustomStepSchema.parse({ kind: 'cubic', to, control1: ctrl1, control2: ctrl2 });

    expect(getPathStepSlots(curve)).toEqual([
      { kind: 'target', slot: 'to', value: to },
      { kind: 'control', slot: 'control', value: ctrl1 },
    ]);
    expect(getPathStepSlots(cubic)).toEqual([
      { kind: 'target', slot: 'to', value: to },
      { kind: 'control', slot: 'control1', value: ctrl1 },
      { kind: 'control', slot: 'control2', value: ctrl2 },
    ]);

    expect(StepSchema.parse(mapPathStepToIR(curve, mappers))).toEqual({
      type: 'step',
      kind: 'curve',
      to: { id: 'to:end' },
      control: [7, 2],
    });
    expect(StepSchema.parse(mapPathStepToIR(cubic, mappers))).toEqual({
      type: 'step',
      kind: 'cubic',
      to: { id: 'to:end' },
      control1: [8, 2],
      control2: [8, 5],
    });

    const passthroughCurve: PathStepTemplate<string> = {
      type: 'step',
      kind: 'curve',
      to: 'nodeA',
      control: [3, 4],
    };
    const passthroughCubic: PathStepTemplate<string> = {
      type: 'step',
      kind: 'cubic',
      to: 'nodeB',
      control1: [1, 2],
      control2: [5, 6],
    };
    const stringMappers = {
      target: (id: string): IRTarget => ({ id }),
      axisTarget: (id: string): IRAxisLineTarget => ({ id }),
    };

    expect(StepSchema.parse(mapPathStepToIR(passthroughCurve, stringMappers))).toEqual({
      type: 'step',
      kind: 'curve',
      to: { id: 'nodeA' },
      control: [3, 4],
    });
    expect(StepSchema.parse(mapPathStepToIR(passthroughCubic, stringMappers))).toEqual({
      type: 'step',
      kind: 'cubic',
      to: { id: 'nodeB' },
      control1: [1, 2],
      control2: [5, 6],
    });
  });

  it('T5: axis-line 仅按 axisTarget 枚举并交由 mappers.axisTarget 处理', () => {
    const axisTarget: CustomAxisTarget = { kind: 'custom-axis', key: 'ax' };
    const axisLine = CustomStepSchema.parse({
      kind: 'axis-line',
      axis: 'horizontal',
      to: axisTarget,
      label: { text: 'H' },
    });

    expect(getPathStepSlots(axisLine)).toEqual([{ kind: 'axisTarget', slot: 'to', value: axisTarget }]);

    const mapped = mapPathStepToIR(axisLine, {
      target: () => {
        throw new Error('axis-line must not call target mapper');
      },
      control: () => {
        throw new Error('axis-line must not call control mapper');
      },
      axisTarget: mapCustomAxisTarget,
    });

    expect(StepSchema.parse(mapped)).toEqual({
      type: 'step',
      kind: 'axis-line',
      axis: 'horizontal',
      to: { id: 'to:ax' },
      label: { text: 'H' },
    });
  });

  it('T6: 与 createPathStepSchema 混合联合槽位端到端闭环一致', () => {
    const MixedTargetSchema = union([CustomTargetSchema, string()]);
    const MixedStepSchema = createPathStepSchema(MixedTargetSchema, CustomControlSchema, MixedTargetSchema);
    const step = MixedStepSchema.parse({ kind: 'rectangle', from: 'n1', to: { kind: 'custom-target', key: 'n2' } });

    expect(getPathStepSlots(step)).toEqual([
      { kind: 'target', slot: 'from', value: 'n1' },
      { kind: 'target', slot: 'to', value: { kind: 'custom-target', key: 'n2' } },
    ]);

    const mapped = mapPathStepToIR(step, {
      target: value => (typeof value === 'string' ? { id: value } : { id: value.key }),
      control: mapCustomControl,
      axisTarget: value => (typeof value === 'string' ? { id: value } : { id: value.key }),
    });
    expect(StepSchema.parse(mapped)).toEqual({
      type: 'step',
      kind: 'rectangle',
      from: { id: 'n1' },
      to: { id: 'n2' },
    });
  });
});
