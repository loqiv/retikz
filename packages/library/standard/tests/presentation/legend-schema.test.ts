import type { IRChild } from '@retikz/core';
import { LayoutAlignment } from '@retikz/layout';
import { describe, expect, it } from 'vitest';

import { createLegend } from '../../src/presentation/legend/composite';
import type { InputLegendConfig } from '../../src/presentation/legend/composite';
import {
  LegendContentKind,
  LegendDirection,
  LegendSampleAlignment,
  LegendWrap,
} from '../../src/presentation/legend/constants';
import { resolveLegend } from '../../src/presentation/legend/resolve';
import { LegendSchema } from '../../src/presentation/legend/schema';
import { fullScopeProps } from '../helpers/scope-props';

const sample: IRChild = { type: 'node', position: [0, 0], text: 'Sample' };
const label: IRChild = { type: 'node', position: [0, 0], text: 'Label' };

const expectIssuePath = (value: unknown, path: string): void => {
  const parsed = LegendSchema.safeParse(value);
  expect(parsed.success).toBe(false);
  if (!parsed.success) {
    expect(parsed.error.issues.some(issue => issue.path.join('.') === path)).toBe(true);
  }
};

describe('LegendSchema 与 resolveLegend 契约', () => {
  it('保持工厂输入稀疏并在解析期展开默认排列、均匀/分轴间距与显式零值', () => {
    const input = {
      content: { kind: LegendContentKind.Items, items: [{ key: 'primary', sample, label }] },
    } satisfies InputLegendConfig;
    const source = createLegend(input);
    expect(source).toEqual({ namespace: 'standard', type: 'legend', ...input });

    expect(resolveLegend(source)).toEqual({
      namespace: 'standard',
      type: 'legend',
      titleGap: 8,
      contentAlign: 'start',
      size: { x: { kind: 'content' }, y: { kind: 'content' } },
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      overflow: 'visible',
      content: {
        kind: 'items',
        direction: 'vertical',
        wrap: 'nowrap',
        gap: { row: 8, column: 8 },
        sampleGap: 8,
        sampleAlign: 'center',
        items: [{ key: 'primary', sample, label }],
      },
    });

    const zero = createLegend({ content: { kind: LegendContentKind.Items, gap: 0, items: [] } });
    const independent = createLegend({
      content: { kind: LegendContentKind.Items, gap: { row: 6, column: 5 }, items: [] },
    });
    expect(resolveLegend(zero).content).toMatchObject({ gap: { row: 0, column: 0 } });
    expect(resolveLegend(independent).content).toMatchObject({ gap: { row: 6, column: 5 } });
  });

  it('允许省略条目与刻度 key，并在解析期自动生成避开显式冲突的容器内唯一键', () => {
    const itemsSource = createLegend({
      content: {
        kind: LegendContentKind.Items,
        items: [{ sample, label }, { key: 'item:0', sample }, { sample }],
      },
    });
    expect(LegendSchema.parse(itemsSource).content).toMatchObject({
      items: [{ sample, label }, { key: 'item:0', sample }, { sample }],
    });
    expect(resolveLegend(itemsSource).content).toMatchObject({
      items: [
        { key: 'item:0:1', sample, label },
        { key: 'item:0', sample },
        { key: 'item:2', sample },
      ],
    });

    const rampSource = createLegend({
      content: {
        kind: LegendContentKind.Ramp,
        sample,
        ticks: [{ offset: 0, label }, { key: 'tick:0', offset: 0.5 }, { offset: 1 }],
      },
    });
    expect(LegendSchema.parse(rampSource).content).toMatchObject({
      ticks: [{ offset: 0, label }, { key: 'tick:0', offset: 0.5 }, { offset: 1 }],
    });
    expect(resolveLegend(rampSource).content).toMatchObject({
      ticks: [
        { key: 'tick:0:1', offset: 0, label },
        { key: 'tick:0', offset: 0.5 },
        { key: 'tick:2', offset: 1 },
      ],
    });
  });

  it('允许 title、items[].label 与 ticks[].label 使用纯文本字符串简写', () => {
    const itemsSource = createLegend({
      title: 'Status',
      content: {
        kind: LegendContentKind.Items,
        items: [{ sample, label: 'Active' }, { sample }],
      },
    });
    expect(LegendSchema.parse(itemsSource)).toMatchObject({
      title: 'Status',
      content: {
        kind: 'items',
        items: [{ sample, label: 'Active' }, { sample }],
      },
    });

    const rampSource = createLegend({
      title: 'Intensity',
      content: {
        kind: LegendContentKind.Ramp,
        sample,
        ticks: [
          { offset: 0, label: 'Low' },
          { offset: 1, label: 'High' },
        ],
      },
    });
    expect(LegendSchema.parse(rampSource)).toMatchObject({
      title: 'Intensity',
      content: {
        kind: 'ramp',
        ticks: [
          { offset: 0, label: 'Low' },
          { offset: 1, label: 'High' },
        ],
      },
    });
  });

  it('复用完整 Core Scope 属性，ramp 与显式配置往返等价', () => {
    const scoped = LegendSchema.parse({
      namespace: 'standard',
      type: 'legend',
      ...fullScopeProps,
      contentAlign: LayoutAlignment.Center,
      content: {
        kind: LegendContentKind.Items,
        direction: LegendDirection.Horizontal,
        wrap: LegendWrap.Wrap,
        sampleAlign: LegendSampleAlignment.End,
        items: [],
      },
    });
    expect(scoped).toMatchObject({ ...fullScopeProps, contentAlign: LayoutAlignment.Center });

    const ramp = createLegend({
      title: label,
      content: {
        kind: LegendContentKind.Ramp,
        sample,
        ticks: [
          { key: 'low', offset: 0, label },
          { key: 'high', offset: 1 },
        ],
      },
    });
    const roundTripped = LegendSchema.parse(JSON.parse(JSON.stringify(ramp)));
    expect(resolveLegend(roundTripped)).toEqual({ ...resolveLegend(ramp), position: [0, 0] });
  });

  it('在精确字段路径上拒绝空白 key、重复 item/tick key 与跨变体混用字段', () => {
    const base = createLegend({ content: { kind: LegendContentKind.Items, items: [] } });

    expectIssuePath({ ...base, content: { kind: 'items', items: [{ key: '   ', sample }] } }, 'content.items.0.key');
    expectIssuePath(
      {
        ...base,
        content: {
          kind: 'items',
          items: [
            { key: 'same', sample },
            { key: 'same', sample },
          ],
        },
      },
      'content.items.1.key',
    );
    expectIssuePath(
      {
        ...base,
        content: {
          kind: 'ramp',
          sample,
          ticks: [
            { key: 'same', offset: 0 },
            { key: 'same', offset: 1 },
          ],
        },
      },
      'content.ticks.1.key',
    );
    expectIssuePath(
      { namespace: 'standard', type: 'legend', content: { kind: 'items', items: [], sample, ticks: [] } },
      'content',
    );
    expectIssuePath(
      { namespace: 'standard', type: 'legend', content: { kind: 'ramp', sample, ticks: [], items: [], wrap: 'wrap' } },
      'content',
    );
  });

  it('在精确路径上拒绝越界或递减的 ramp 刻度 offset', () => {
    const base = { namespace: 'standard', type: 'legend', content: { kind: 'ramp', sample } } as const;

    expectIssuePath(
      { ...base, content: { ...base.content, ticks: [{ key: 'low', offset: -0.01 }] } },
      'content.ticks.0.offset',
    );
    expectIssuePath(
      { ...base, content: { ...base.content, ticks: [{ key: 'high', offset: 1.01 }] } },
      'content.ticks.0.offset',
    );
    expectIssuePath(
      {
        ...base,
        content: {
          ...base.content,
          ticks: [
            { key: 'high', offset: 0.8 },
            { key: 'low', offset: 0.2 },
          ],
        },
      },
      'content.ticks.1.offset',
    );
  });
});
