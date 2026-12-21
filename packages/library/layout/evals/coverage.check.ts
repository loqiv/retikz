import { expect, it } from 'vitest';
import { ZodType } from 'zod';

import { inspectSchemaEvalCoverage } from '../../../../scripts/evals';
import * as layout from '../src';
import { suite as flex } from './flex/suite';
import { suite as grid } from './grid/suite';
import { suite as overlay } from './overlay/suite';
import { suite as track } from './track/suite';

it('每个公开布局定义均绑定到同命名空间、同类型的评测契约', () => {
  const suites = [flex, grid, overlay, track];
  const definitions = Object.values(layout).filter(
    value =>
      typeof value === 'object' && 'namespace' in value && 'type' in value && 'schema' in value && 'compose' in value,
  );
  expect(definitions.map(d => [d.namespace, d.type]).sort()).toEqual(
    suites.map(s => [s.cases[0].expected.namespace, s.cases[0].expected.type]).sort(),
  );
  for (const { type, schema } of definitions) {
    const suite = suites.find(s => s.cases[0].expected.type === type);
    expect(suite?.schema, type).toBe(schema);
  }
});

it('完整容器、子项及组合输入覆盖包根公开作者 schema', () => {
  const flexItems = flex.cases.flatMap(c => c.expected.children ?? []);
  const gridItems = grid.cases.flatMap(c => c.expected.children ?? []);
  const overlayItems = overlay.cases.flatMap(c => c.expected.children ?? []);
  const trackItems = track.cases.flatMap(c => c.expected.children ?? []);
  const witnessed = [...flexItems, ...gridItems, ...overlayItems];
  const publicInputs = Object.entries(layout)
    .filter(([name, value]) => value instanceof ZodType && !name.includes('Artifact'))
    .map(([name]) => name)
    .sort();
  const samples: Record<string, Array<unknown>> = {
    FlexLayoutSchema: flex.cases.map(c => c.expected),
    GridLayoutSchema: grid.cases.map(c => c.expected),
    OverlayLayoutSchema: overlay.cases.map(c => c.expected),
    FlexLayoutItemSchema: flexItems,
    GridLayoutItemSchema: gridItems,
    OverlayLayoutItemSchema: overlayItems,
    LayoutItemSchema: [...witnessed, ...trackItems],
    TrackLayoutSchema: track.cases.map(c => c.expected),
    TrackLayoutItemSchema: trackItems,
    TrackLayoutSlotSchema: trackItems.flatMap(i => i.slots),
    TrackLayoutTrackSchema: track.cases.flatMap(c => c.expected.tracks ?? []),
    LayoutSelfPointSchema: overlayItems.map(i => (i.placement?.kind === 'positioned' ? i.placement.self : undefined)),
    LayoutItemBaseSchema: witnessed.map(({ kind, key, margin, child }) => ({ kind, key, margin, child })),
    LayoutContainerBoxSchema: flex.cases.map(({ expected: { size, padding, overflow } }) => ({
      size,
      padding,
      overflow,
    })),
    LayoutSizeSchema: flex.cases.map(c => c.expected.size),
    LayoutAxisSizeSchema: flex.cases.flatMap(c => Object.values(c.expected.size ?? {})),
    LayoutOverflowSchema: flex.cases.map(c => c.expected.overflow),
    LayoutAlignmentWithBaselineSchema: flex.cases.map(c => c.expected.alignItems),
    LayoutDistributionSchema: flex.cases.map(c => c.expected.alignContent),
    FlexMainDistributionSchema: flex.cases.map(c => c.expected.justifyContent),
    LayoutAlignmentSchema: grid.cases.map(c => c.expected.justifyItems),
    LayoutGapSchema: grid.cases.map(c =>
      typeof c.expected.gap === 'number' ? c.expected.gap : c.expected.gap?.column,
    ),
    LayoutRowColumnGapSchema: [...flex.cases.map(c => c.expected.gap), ...grid.cases.map(c => c.expected.gap)],
    GridPlacementSchema: grid.cases.flatMap(c => c.expected.children?.map(i => i.column) ?? []),
    LayoutTrackSizeSchema: grid.cases.flatMap(c => c.expected.columns),
    LayoutTrackBreadthSchema: grid.cases.flatMap(c => c.expected.columns.filter(t => t.kind !== 'minmax')),
    OverlayPlacementSchema: overlay.cases.flatMap(c => c.expected.children?.map(i => i.placement) ?? []),
  };
  expect(Object.keys(samples).sort()).toEqual(publicInputs);
  for (const [name, values] of Object.entries(samples)) {
    const schema = layout[name as keyof typeof layout];
    expect(schema).toBeInstanceOf(ZodType);
    if (schema instanceof ZodType)
      for (const value of values.filter(v => v !== undefined)) expect(schema.safeParse(value).success, name).toBe(true);
    expect(
      values.some(v => v !== undefined),
      name,
    ).toBe(true);
  }
});

it('作者字段均映射到真实题目的赋值断言；共享结构在代表性宿主检查', () => {
  const reports = [
    inspectSchemaEvalCoverage(flex.contract, flex.cases, flex.grade),
    inspectSchemaEvalCoverage(grid.contract, grid.cases, grid.grade),
    inspectSchemaEvalCoverage(overlay.contract, overlay.cases, overlay.grade),
    inspectSchemaEvalCoverage(track.contract, track.cases, track.grade),
  ];
  const slotPointer = reports[3].entries.find(
    e => e.path === '$.children[*].slots[*]' && e.description === layout.TrackLayoutSlotSchema.description,
  )?.pointer;
  expect(slotPointer).toBeDefined();
  // Core 的 Node、Path、Coordinate、Scope 通过裸槽复用同一路径，不能把它们的描述归为布局策略。
  const slotDescriptions = new Set([
    layout.TrackLayoutSlotSchema.description,
    layout.TrackLayoutSlotSchema.options[2].description,
  ]);
  const groups = new Map<string, boolean>();
  for (const [index, report] of reports.entries())
    for (const entry of report.entries) {
      // child 本身须判分，递归内容由 Core 拥有；布局只要求保真，不穷举 Core 图元。
      if (entry.path.includes('.child.') || entry.path.includes('.child[')) continue;
      if (entry.path.endsWith('.child') && entry.kind !== 'property') continue;
      const path = entry.path;
      // 裸槽允许完整 Core Child。保留槽的三种表示、包装字段与 nullable 分支，子图元内部由 Core 评分。
      if (index === 3 && path.startsWith('$.children[*].slots[*]')) {
        const slot = '$.children[*].slots[*]';
        if (path === slot && entry.kind === 'description' && !slotDescriptions.has(entry.description)) continue;
        if (path === slot && entry.kind === 'branch' && !entry.pointer.startsWith(slotPointer + '/anyOf/')) continue;
        if (path !== slot && path !== slot + '.justify' && path !== slot + '.child') continue;
      }
      const shared =
        /^\$\.(size|padding|overflow|gap|id|key|pointerEvents|paintOnly)(\.|$)|^\$\.children\[\*\]\.(key|margin|child)(\.|$)/.test(
          path,
        );
      // 轨道及 placement 的相同子字段不因使用位置重复出题。
      const key =
        (shared ? 'box' : index) +
        ':' +
        path
          .replace(/\.(columns\[\*\]|rows\[\*\]|implicitColumn|implicitRow)(?=\.)/, '.track')
          .replace(/\.children\[\*\]\.(row|column)\./, '.children[*].axis.') +
        ':' +
        entry.kind +
        ':' +
        (entry.description ?? '') +
        ':' +
        (entry.pointer.match(/\/(?:anyOf|oneOf)\/\d+/g) ?? []).join('');
      groups.set(key, groups.get(key) === true || entry.status === 'direct');
    }
  expect([...groups].filter(([, hit]) => !hit).map(([key]) => key)).toEqual([]);
});
