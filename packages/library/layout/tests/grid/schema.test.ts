import type { IRChild } from '@retikz/core';
import { ChildSchema } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type {
  InputGridLayoutConfig,
  IRGridLayoutItem,
  IRGridPlacement,
  IRLayoutTrackBreadth,
  IRLayoutTrackSize,
} from '../../src';
import {
  createGridLayout,
  LAYOUT_MAX_TRACKS_PER_AXIS,
  GridAutoFlow,
  GridLayoutSchema,
  GridOverlapPolicy,
  LayoutAlignmentWithBaseline,
  LayoutDistribution,
  LayoutItemKind,
} from '../../src';
import { resolveGridGroup } from '../../src/grid/resolve';

const child: IRChild = { type: 'node', position: [0, 0], text: 'Revenue' };

/** 外部 payload 的唯一 schema 入口 */
const parseGridLayout = (input: Record<string, unknown>) =>
  GridLayoutSchema.parse({ namespace: 'layout', type: 'grid', ...input });

describe('GridLayout schema 和工厂', () => {
  it('根据作者输入默认值创建规范的 JSON IR', () => {
    const item = { kind: LayoutItemKind.Grid, key: 'label', child } satisfies IRGridLayoutItem;
    const input = { columns: [{ kind: 'fixed', value: 20 }], children: [item] } satisfies InputGridLayoutConfig;
    const source = createGridLayout(input);

    expect(source).toEqual({ namespace: 'layout', type: 'grid', ...input });
    const parsedSource = parseGridLayout(input);
    expect(parsedSource).toMatchObject({ gap: 0, rows: [], overlap: 'reject' });
    expect(resolveGridGroup(parsedSource, parsedSource.children)).toEqual(
      resolveGridGroup(source, source.children ?? []),
    );

    const parsed = resolveGridGroup(source, source.children ?? []);

    expect(parsed).toEqual({
      size: { x: { kind: 'content' }, y: { kind: 'content' } },
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      overflow: 'visible',
      columns: [{ kind: 'fixed', value: 20 }],
      rows: [],
      implicitColumn: { kind: 'content', mode: 'natural' },
      implicitRow: { kind: 'content', mode: 'natural' },
      autoFlow: 'row',
      overlap: 'reject',
      gap: { column: 0, row: 0 },
      justifyItems: 'stretch',
      alignItems: 'stretch',
      justifyContent: 'start',
      alignContent: 'start',
      children: [
        {
          kind: 'grid',
          key: 'label',
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
          column: { span: 1 },
          row: { span: 1 },
        },
      ],
    });
    expect(ChildSchema.safeParse(source.children?.[0]?.child).success).toBe(true);
  });

  it('保持跟踪、放置和项目输入与解析的 schema 输出保持一致', () => {
    const breadth = { kind: 'content', mode: 'minimum' } satisfies IRLayoutTrackBreadth;
    const track = { kind: 'minmax', min: breadth, max: { kind: 'fraction', factor: 2 } } satisfies IRLayoutTrackSize;
    const placement = { start: 0 } satisfies IRGridPlacement;

    expect(
      parseGridLayout({ columns: [track], children: [{ kind: 'grid', key: 'a', child, column: placement }] }),
    ).toMatchObject({ columns: [track], children: [{ column: { start: 0 } }] });
  });

  it('接受没有起点的跨度作为自动放置轴', () => {
    const autoSpan = { span: 2 } satisfies IRGridPlacement;

    expect(
      parseGridLayout({
        columns: [{ kind: 'fixed', value: 20 }],
        children: [{ kind: 'grid', key: 'span', child, column: autoSpan }],
      }).children[0]?.column,
    ).toEqual({ span: 2 });
  });

  it('将省略的项目键保留在 Source IR 之外', () => {
    const parsed = parseGridLayout({
      columns: [{ kind: 'fixed', value: 20 }],
      children: [{ kind: LayoutItemKind.Grid, child }],
    });

    expect(parsed.children[0]).not.toHaveProperty('key');
  });

  it('拒绝在编写的跨度路径上的轨道防护装置上方的自动跨度', () => {
    const result = GridLayoutSchema.safeParse({
      namespace: 'layout',
      type: 'grid',
      columns: [{ kind: 'fixed', value: 20 }],
      children: [
        {
          kind: 'grid',
          key: 'guard',
          child,
          column: { span: LAYOUT_MAX_TRACKS_PER_AXIS + 1 },
        },
      ],
    });

    expect(result.success).toBe(false);

    if (result.success) throw new Error('Expected GridLayout auto span to fail schema validation');

    expect(result.error.issues.some(issue => issue.path.join('.') === 'children.0.column.span')).toBe(true);
  });

  it('拒绝无效的轨道、放置、重复的键和每个嵌套的未知字段', () => {
    const base = { columns: [{ kind: 'fixed', value: 20 }], children: [] } satisfies InputGridLayoutConfig;
    const invalid = [
      { kind: 'fraction', factor: 0 },
      { kind: 'fraction', factor: -1 },
      { kind: 'minmax', min: { kind: 'fraction', factor: 1 }, max: { kind: 'fixed', value: 2 } },
      { kind: 'minmax', min: { kind: 'fixed', value: 3 }, max: { kind: 'fixed', value: 2 } },
    ];

    for (const track of invalid) expect(() => parseGridLayout({ ...base, columns: [track] })).toThrow();

    expect(() => parseGridLayout({ ...base, columns: [{ kind: 'fixed', value: 1, extra: true }] })).toThrow();
    expect(() =>
      parseGridLayout({
        ...base,
        children: [{ kind: 'grid', key: 'a', child, column: { start: -1 } }],
      }),
    ).toThrow();
    expect(() =>
      parseGridLayout({
        ...base,
        children: [{ kind: 'grid', key: 'a', child, row: { start: 0, span: 0 } }],
      }),
    ).toThrow();
    expect(() =>
      parseGridLayout({
        ...base,
        children: [
          { kind: 'grid', key: 'same', child },
          { kind: 'grid', key: 'same', child },
        ],
      }),
    ).toThrow(/duplicate/i);
    expect(() => parseGridLayout({ ...base, children: [{ kind: 'flex', key: 'a', child }] })).toThrow();
    expect(() => parseGridLayout({ ...base, columnGap: 0 })).toThrow();
    expect(() => parseGridLayout({ ...base, rowGap: 0 })).toThrow();
    expect(() => parseGridLayout({ ...base, gap: -1 })).toThrow();
    expect(() => parseGridLayout({ ...base, gap: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => parseGridLayout({ ...base, gap: { row: 4 } })).toThrow();
    expect(() => parseGridLayout({ ...base, gap: { row: 4, column: -1 } })).toThrow();
    expect(() => parseGridLayout({ ...base, gap: { row: 4, column: 8, extra: true } })).toThrow();
    expect(() => GridLayoutSchema.parse({ namespace: 'layout', type: 'grid', ...base, unknown: true })).toThrow();
    expect(resolveGridGroup(createGridLayout({ ...base, gap: 6 }), []).gap).toEqual({ column: 6, row: 6 });
    expect(resolveGridGroup(createGridLayout({ ...base, gap: { row: 4, column: 8 } }), []).gap).toEqual({
      column: 8,
      row: 4,
    });
  });

  it('保持对齐子集、流量值和公共轨道防护准确', () => {
    expect(LAYOUT_MAX_TRACKS_PER_AXIS).toBe(10_000);
    expect(Object.values(GridAutoFlow)).toEqual(['row', 'column']);
    expect(Object.values(GridOverlapPolicy)).toEqual(['reject', 'allow']);
    expect(
      parseGridLayout({
        columns: [{ kind: 'content', mode: 'natural' }],
        autoFlow: GridAutoFlow.Column,
        overlap: GridOverlapPolicy.Allow,
        alignItems: LayoutAlignmentWithBaseline.FirstBaseline,
        justifyContent: LayoutDistribution.SpaceEvenly,
        children: [],
      }),
    ).toMatchObject({ autoFlow: 'column', overlap: 'allow', alignItems: 'first-baseline' });
    expect(() =>
      parseGridLayout({
        columns: [{ kind: 'fixed', value: 1 }],
        children: [{ kind: 'grid', key: 'a', child, justifySelf: LayoutAlignmentWithBaseline.FirstBaseline }],
      }),
    ).toThrow();
    expect(() =>
      parseGridLayout({
        columns: Array.from({ length: LAYOUT_MAX_TRACKS_PER_AXIS + 1 }, () => ({ kind: 'fixed', value: 1 })),
      }),
    ).toThrow();
  });
});
