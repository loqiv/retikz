import {
  LabelVisualStyleSchema,
  NodeSchema,
  PathSchema,
  PathTransformSchema,
  resolveCoreProviderDependencies,
  ScopePropertiesSchema,
} from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import * as rootApi from '@retikz/standard';
import * as block from '@retikz/standard/block';
import * as collection from '@retikz/standard/collection';
import * as presentation from '@retikz/standard/presentation';
import * as ribbon from '@retikz/standard/ribbon';
import * as shape from '@retikz/standard/shape';
import { expect, it } from 'vitest';
import { ZodObject, ZodDefault, ZodType, ZodUnion } from 'zod';

import { inspectSchemaEvalCoverage, isJsonObject } from '../../../../scripts/evals';
import { CellLayoutSchema } from '../src/collection/_cell/schema';
import { ArrayLayoutSchema } from '../src/collection/array/schema';
import { ChainConnectionSchema, ChainLayoutSchema } from '../src/collection/chain/schema';
import { QueueLayoutSchema } from '../src/collection/queue/schema';
import { StackLayoutSchema } from '../src/collection/stack/schema';
import { TreeLayoutSchema } from '../src/collection/tree/schema';
import { LegendItemsContentSchema, LegendRampContentSchema } from '../src/presentation/legend/schema';
import { gradedValuePaths } from './subject';
import { suites } from './suites';

const families = { rootApi, shape, ribbon, presentation, collection, block };
const bySchema = new Map(suites.map(s => [s.schema, s]));
const standardSuites = suites.filter(s => s.cases[0].expected.namespace === 'standard');
const byType = new Map(standardSuites.map(s => [s.cases[0].expected.type, s]));

it('keeps ids unique and ties each public registration to its own input', () => {
  const ids = suites.flatMap(s => s.cases.map(c => c.id));
  expect(new Set(ids).size).toBe(ids.length);
  expect(bySchema.size).toBe(suites.length);

  expect(byType.size).toBe(standardSuites.length);
  const definitionTypes: Array<string> = [];
  const roots: Array<string> = [];
  const parts = block.BlockPartSchema.options.map(schema => schema.shape.type.value);
  const authorTypes = [
    ...Object.values(shape.StandardShapeType),
    ...Object.values(ribbon.StandardRibbonType),
    ...Object.values(collection.StandardCollectionType),
    ...Object.values(presentation.StandardPresentationType),
  ];
  const allTypes = [...authorTypes, ...Object.values(block.StandardBlockType)];
  expect([...byType.keys()].toSorted()).toEqual(allTypes.toSorted());

  for (const api of [shape, ribbon, presentation, collection]) {
    for (const [name, def] of Object.entries(api)) {
      if (!name.endsWith('Definition')) continue;
      if (!('schema' in def) || !('type' in def)) throw Error(name);
      expect(byType.get(def.type)?.schema, name).toBe(def.schema);
      expect(def.namespace, name).toBe('standard');
      definitionTypes.push(def.type);
    }
  }
  for (const def of block.blockDefinitions) {
    expect(byType.get(def.type)?.schema).toBe(def.schema);
    expect(def.namespace).toBe('standard');
    definitionTypes.push(def.type);
  }
  // 独立核对定义和贡献。代码实体经 contribution 暴露，Shape、Grid、Axes 直接提供定义。
  expect(definitionTypes.toSorted()).toEqual([...authorTypes, ...parts].toSorted());
  for (const api of Object.values(families)) {
    for (const contribution of Object.values(api)) {
      if (
        typeof contribution !== 'object' ||
        !contribution ||
        !('roots' in contribution) ||
        !('providers' in contribution)
      )
        continue;
      const resolved = resolveCoreProviderDependencies({ contributions: [contribution] });
      for (const root of contribution.roots) {
        if (root.capability !== 'composite') continue;
        expect(root.namespace, root.type).toBe('standard');
        const suite = byType.get(root.type);
        expect(suite, root.type).toBeDefined();
        expect(
          resolved.composites?.find(d => d.namespace === root.namespace && d.type === root.type)?.schema,
          root.type,
        ).toBe(suite?.schema);
        roots.push(root.type);
      }
    }
  }
  expect(roots.toSorted()).toEqual(
    [
      ...Object.values(collection.StandardCollectionType),
      presentation.StandardPresentationType.Legend,
      presentation.StandardPresentationType.Surface,
      ...Object.values(block.StandardBlockType),
    ].toSorted(),
  );
  expect(
    block.codeEntityProviderContribution.roots
      .map(root => {
        if (root.capability !== 'composite') throw Error('Unexpected entity provider');
        return root.type;
      })
      .toSorted(),
  ).toEqual(block.CodeEntitySchema.options.map(schema => bySchema.get(schema)!.cases[0].expected.type).toSorted());
});

// JSON Schema 复用同一 Cell 引用时只有一个代表路径。直接区分默认格与局部格，
// 通用布局字段按角色共享，单格宽度及圆角覆盖须由每种宿主各自证明。Array 有独立宽度契约。
it('共享单元配置不借用另一层或其他宿主的覆写证据', () => {
  const defaults = new Set<string>();
  const locals = new Set<string>();
  for (const [type, cell] of [
    ['map', '$.entries[*].key'],
    ['matrix', '$.items[*][*]'],
    ['chain', '$.items[*]'],
    ['queue', '$.items[*]'],
    ['stack', '$.items[*]'],
  ] as const) {
    const suite = byType.get(type)!;
    const paths = gradedValuePaths(suite);
    for (const [prefix, fields] of [
      ['$.defaultCell', defaults],
      [cell, locals],
    ] as const) {
      expect(paths, type).toContain(prefix + '.style.cornerRadius');
      expect(paths, type).toContain(prefix + '.layout.' + (prefix === cell ? 'width' : 'padding'));
      for (const key of Object.keys(CellLayoutSchema.shape)) if (paths.has(prefix + '.layout.' + key)) fields.add(key);
    }
  }
  for (const fields of [defaults, locals]) expect(fields).toEqual(new Set(Object.keys(CellLayoutSchema.shape)));
});

// 只借用指定宿主的配置检查；不能用其他地方碰巧同形的对象占位。
const nested: Record<string, [ZodType, ...Array<string>]> = {
  RibbonStartSchema: [ribbon.RibbonSchema, 'start'],
  RibbonEndSchema: [ribbon.RibbonSchema, 'end'],
  RibbonViaSchema: [ribbon.RibbonSchema, 'via.*'],
  RibbonWidthSchema: [ribbon.RibbonSchema, 'width'],
  RibbonWidthStopSchema: [ribbon.RibbonSchema, 'width.stops.*'],
  RibbonCapSchema: [ribbon.RibbonSchema, 'start.cap', 'end.cap'],
  RibbonLabelSchema: [ribbon.RibbonSchema, 'label', 'label.*'],
  GridLineDirectionSchema: [presentation.GridSchema, 'line', 'line.vertical', 'line.horizontal'],
  SurfaceBackgroundSchema: [presentation.SurfaceSchema, 'background'],
  SurfaceBorderSchema: [presentation.SurfaceSchema, 'border'],
  CodeSignatureSchema: [block.CodeMethodSchema, 'signature'],
  CodeParameterSchema: [block.CodeMethodSchema, 'signature.parameters.*'],
  CodeLogicSchema: [block.CodeMethodSchema, 'logic'],
};

function select(value: JsonValue, path: Array<string>, prefix = '$'): Array<{ value: JsonValue; prefix: string }> {
  if (!path.length) return [{ value, prefix }];
  const [key, ...rest] = path;
  if (key === '*')
    return Array.isArray(value) ? value.flatMap((child, i) => select(child, rest, prefix + '[' + i + ']')) : [];
  return isJsonObject(value) && Object.hasOwn(value, key) ? select(value[key], rest, prefix + '.' + key) : [];
}

// 只用原始输入举证：解析后自动补齐的默认值不算。递归子项在有限的公开入口上分层检查。
function checkMembers(name: string, schema: ZodType, samples: Array<JsonValue>) {
  const input = schema instanceof ZodDefault ? schema.unwrap() : schema;
  const variants = input instanceof ZodUnion ? input.options : [input];
  for (const option of variants) {
    if (!(option instanceof ZodType)) throw Error(name);
    const matches = samples.filter(value => option.safeParse(value).success);
    expect(matches.length, name).toBeGreaterThan(0);
    if (!(option instanceof ZodObject)) continue;
    for (const key of Object.keys(option.shape)) {
      if (schema === ribbon.RibbonLabelSchema && Object.hasOwn(LabelVisualStyleSchema.shape, key)) continue;
      expect(
        matches.some(value => isJsonObject(value) && Object.hasOwn(value, key)),
        name + '.' + key,
      ).toBe(true);
    }
  }
}

for (const [family, api] of Object.entries(families))
  for (const [name, schema] of Object.entries(api)) {
    if (!(schema instanceof ZodType)) continue;
    it(family + ' / ' + name + ' 有经判分的输入及各联合分支', () => {
      const direct = bySchema.get(schema);
      let samples: Array<JsonValue>;
      if (direct) samples = direct.cases.map(c => c.expected);
      else if (schema === block.BlockPartSchema || schema === block.CodeEntitySchema) {
        samples = (
          schema === block.BlockPartSchema ? block.BlockPartSchema.options : block.CodeEntitySchema.options
        ).flatMap(option => bySchema.get(option)!.cases.map(c => c.expected));
      } else {
        expect(nested[name], name).toBeDefined();
        const [host, ...paths] = nested[name];
        const suite = bySchema.get(host)!;
        samples = suite.cases.flatMap(item => {
          const score = suite.grade(item, JSON.stringify(item.expected));
          if (!score.success) return [];
          return paths
            .flatMap(path => select(item.expected, path.split('.')))
            .filter(({ value, prefix }) => {
              if (!schema.safeParse(value).success) return false;
              const targets =
                isJsonObject(value) && Object.keys(value).length
                  ? Object.keys(value).map(key => prefix + '.' + key)
                  : [prefix];
              return targets.every(target =>
                score.checks.some(
                  c =>
                    c.passed &&
                    c.kind === 'value' &&
                    (c.path === target || c.path.startsWith(target + '.') || c.path.startsWith(target + '[')),
                ),
              );
            })
            .map(s => s.value);
        });
        checkMembers(name, schema, samples);
      }
      expect(samples.length).toBeGreaterThan(0);
      const input = schema instanceof ZodDefault ? schema.unwrap() : schema;
      if (!Object.hasOwn(nested, name) && input instanceof ZodUnion)
        for (const option of input.options) {
          if (!(option instanceof ZodType)) throw Error(name);
          expect(
            samples.some(value => option.safeParse(value).success),
            name,
          ).toBe(true);
        }
    });
  }

// Core 通用外观由 Core 题库负责；Block 外框和代码实体共用的分区配置各在一个完整宿主检查。
const regionKeys = new Set([
  'size',
  'padding',
  'gap',
  'overflow',
  'background',
  'border',
  'cornerRadius',
  'alignItems',
  'justifyContent',
]);
const regions = new Set<ZodType>([
  block.BlockContentSchema,
  block.BlockHeaderSchema,
  block.BlockFooterSchema,
  block.BlockSectionSchema,
  block.BlockFieldSchema,
  block.CodeBlockFieldsSchema,
  ...block.CodeEntitySchema.options,
]);
const entities = new Set<ZodType>(block.CodeEntitySchema.options);
const sectionKeys = new Set([
  'color',
  'note',
  'description',
  'templates',
  'sectionOrder',
  'sectionIds',
  'sectionTitles',
  'sectionFootnotes',
  'sectionFieldDirections',
  'hiddenSectionTitles',
]);

// 公开嵌套契约由 checkMembers 验证；这里追入没有独立导出、由宿主定义的对象。
// 同一 Axis 在 x/y 复用，同一网格线在分向/统一配置复用。Core 的文本、画笔、子图元内部不在此展开。
function localField(type: JsonValue, path: string) {
  if (
    typeof type === 'string' &&
    Object.hasOwn(shape, type + 'Definition') &&
    /^\$\.(?:box|radius|innerRadius)\.\w+$/.test(path)
  )
    return path;
  if (type === 'ribbon') {
    if (
      /^\$\.(?:start|end|via\[\*\])(?:\.cap)?\.\w+$/.test(path) ||
      /^\$\.width(?:\.stops\[\*\])?\.\w+$/.test(path) ||
      /^\$\.label(?:\[\*\])?(?:\.position)?\.\w+$/.test(path)
    ) {
      const labelField = /^\$\.label(?:\[\*\])?\.(\w+)$/.exec(path)?.[1];
      if (labelField && Object.hasOwn(LabelVisualStyleSchema.shape, labelField)) return undefined;
      return path;
    }
  }
  if (type === 'axes') {
    const field = path.replace(/^\$\.[xy]\./, '$.axis.');
    if (
      /^\$\.(?:origin|axis)(?:\.(?:extent|line|grid|label|ticks(?:\.(?:source|labels(?:\.entries\[\*\])?))?))?\.\w+$/.test(
        field,
      )
    )
      return field;
  }
  if (type === 'grid') {
    const field = path.replace(/^\$\.line\.(horizontal|vertical)\./, '$.line.');
    if (/^\$\.(?:bounds|border|line(?:\.major)?)\.\w+$/.test(field)) return field;
  }
  if (type === 'legend' && /^\$\.content(?:\.(?:gap|items\[\*\]|ticks\[\*\]))?\.\w+$/.test(path)) return path;
  if (typeof type === 'string' && Object.values(collection.StandardCollectionType).some(value => value === type)) {
    if (
      /^\$\.(?:layout(?:\.(?:gap|branchAlign))?|skeleton(?:\.items\[\*\])?|index(?:\.(?:row|column))?|defaultConnection|defaultNode|defaultCell(?:\.(?:key|value))?)\.\w+$/.test(
        path,
      )
    )
      return path;
    if (type === 'tree' && path !== '$.root.connection' && /^\$\.root(?:\.children\[\*\])?\.\w+$/.test(path))
      return path;
    if (
      /^\$\.(?:entries\[\*\](?:\.(?:key|value))?|items\[\*\](?:\[\*\]|\.(?:layout|branches\[\*\]))?)\.\w+$/.test(path)
    )
      return path;
  }
  if (type === 'blockField' && path.startsWith('$.anchorOutset.')) return path;
  if ((type === 'stack' || type === 'queue') && /^\$\.arrow(?:\.(?:input|output))?\.\w+$/.test(path))
    return path.replace(/\.(input|output)\./, '.side.');

  if (type === 'functionBlock' && /^\$\.returns(?:\.fields\[\*\])?\.\w+$/.test(path)) return path;
  if (path.startsWith('$.logic.body.')) return path;
  return undefined;
}

// 各实体的同源行声明允许共享见证；重载、顶层参数和行内参数分别核对，不能以并非同一职责的同名字段替代。
function entityField(type: JsonValue, path: string) {
  if (typeof type !== 'string' || !type.endsWith('Block')) return undefined;
  if (
    /^\$\.(?:templates|attributes|staticAttributes|methods|staticMethods|constructor|constructors|params|dependencies|entries|imports|modules|exports|internals)\[\*\](?:\.params\[\*\])?\.\w+$/.test(
      path,
    )
  ) {
    return path
      .replace(/^\$\.(dependencies|entries|imports|modules|exports|internals)\[/, '$.entry[')
      .replace(/^\$\.staticAttributes\[/, '$.attributes[')
      .replace(/^\$\.staticMethods\[/, '$.methods[')
      .replace(/^\$\.constructors\[/, '$.constructor[');
  }
  if (/^\$\.body\.sections\[\*\]\.\w+$/.test(path)) return path;
  return undefined;
}

function ownsBranch(type: JsonValue, path: string) {
  if (path === '$') return true;
  if (type === 'ribbon') {
    return /^\$\.(?:start(?:\.cap)?|end(?:\.cap)?|via\[\*\]|width|label(?:\[\*\])?)$/.test(path);
  }
  if (type === 'axes') return /^\$\.[xy]\.(extent|line|grid|ticks(?:\.(?:source|labels))?)$/.test(path);
  if (type === 'grid') return ['$.bounds', '$.bounds.position', '$.line'].includes(path);
  if (type === 'legend') return path === '$.content';
  if (typeof type === 'string' && Object.values(collection.StandardCollectionType).some(value => value === type)) {
    return /^\$\.(?:skeleton|items\[\*\](?:\[\*\])?|root|dataExpand|defaultConnection|layout\.gap)$/.test(path);
  }
  if (type === 'arc') return path === '$.radius';
  return path === '$.logic.body';
}

for (const suite of suites) {
  for (const item of suite.cases)
    it(item.id, () => {
      expect(JSON.parse(suite.prompt(item)!.user)).toEqual({ schema: suite.contract, task: item.task });
      expect(suite.grade(item, JSON.stringify(item.expected))).toMatchObject({ success: true, diagnostics: [] });
      expect(suite.grade(item, JSON.stringify({ ...item.expected, ...item.wrong }))).toMatchObject({
        success: false,
        schemaValid: true,
      });
    });
}

it('入口、私有嵌套对象与相关分支须有实际命中的字段路径', () => {
  const coverage = new Map<string, boolean>();
  for (const suite of suites) {
    const first = suite.cases[0];
    const type = first.expected.type;
    const scope = type ?? first.id;
    const report = inspectSchemaEvalCoverage(suite.contract, suite.cases, suite.grade);

    for (const entry of report.entries) {
      const path = entry.path;
      let key: string;
      if (entry.kind === 'branch' && ownsBranch(type, path)) {
        const field = type === 'axes' ? path.replace(/^\$\.[xy]\./, '$.axis.') : path;
        // 同一属性的嵌套 union 可能有相同末级编号，必须保留完整分支指针。
        const pointer =
          type === 'axes' ? entry.pointer.replace(/^#\/properties\/[xy]\//, '#/properties/axis/') : entry.pointer;
        key = scope + ' ' + field + ' ' + pointer;
      } else if (entry.kind === 'property' || entry.kind === 'description') {
        const shared = entityField(type, path);
        const local = localField(type, path);
        if (shared) key = 'entity ' + shared;
        else if (local) key = scope + ' ' + local;
        else {
          if (!/^\$\.\w+$/.test(path)) continue;
          const field = path.slice(2);
          if (Object.hasOwn(ScopePropertiesSchema.shape, field)) continue;
          if (
            (type === 'blockTitle' || type === 'blockDescription') &&
            field !== 'text' &&
            Object.hasOwn(NodeSchema.shape, field)
          )
            continue;
          if (
            typeof type === 'string' &&
            Object.hasOwn(shape, type + 'Definition') &&
            !(type === 'rectangle' && field === 'cornerRadius') &&
            Object.hasOwn(PathSchema.shape, field)
          )
            continue;
          if (type === 'ribbon' && Object.hasOwn(PathTransformSchema.shape, field)) continue;
          if (regions.has(suite.schema) && regionKeys.has(field)) continue;
          if (entities.has(suite.schema) && suite.schema !== block.ObjectBlockSchema && sectionKeys.has(field))
            continue;
          key = scope + ' ' + path;
        }
      } else continue;
      key = entry.kind + ' ' + key;
      coverage.set(key, coverage.get(key) === true || entry.status === 'direct');
    }
  }
  expect([...coverage].filter(([, hit]) => !hit).map(([key]) => key)).toEqual([]);
}, 30000);

// JSON Schema 不能表达全部 refinement。用完整参考输入局部扰动，确认权威校验仍然参与判分。
it('拒绝几何冲突、非唯一键、非法引用及互斥输入', () => {
  const invalid: Record<string, [Record<string, JsonValue>, string, string]> = {
    'ribbon-sankey': [
      {
        width: {
          stops: [
            { offset: 0.5, width: 10 },
            { offset: 0.4, width: 12 },
          ],
        },
      },
      'width.stops.1.offset',
      'strictly increasing',
    ],
    'ribbon-line-align': [{ start: { position: [10, 0], curve: 'line' } }, 'start.curve', 'Unrecognized key'],
    'ribbon-cap-arrow-align': [{ label: [] }, 'label.0', 'expected object'],
    'star-fixed': [{ innerRadius: 21 }, 'innerRadius', 'cannot exceed'],
    'grid-split': [
      { line: { vertical: { spacing: 0.000001, origin: 0 }, horizontal: { spacing: 6 } } },
      'line.vertical.spacing',
      'exceeds',
    ],
    'axes-positive': [
      { x: { extent: 80, ticks: { source: { kind: 'values', values: [2, 1] } } } },
      'x.ticks.source.values.1',
      'strictly increasing',
    ],
    'axes-signed': [
      { x: { extent: 80, ticks: { source: { kind: 'values', values: [0] } } } },
      'x.ticks.source.values.0',
      'exclude the origin',
    ],
    'axes-details': [
      { x: { extent: 80, ticks: { source: { kind: 'values', values: [81] } } } },
      'x.ticks.source.values.0',
      'inside the axis extent',
    ],
    'map-cells': [{ entries: [{ key: { id: 'dup' }, value: { id: 'dup' } }] }, 'entries.0.value.id', 'Duplicate cell'],
    'matrix-axes': [{ index: { column: { labels: ['X'] } } }, 'index.column.labels', 'axis length'],
    'queue-ends': [{ items: [{ id: 'dup' }, { id: 'dup' }] }, 'items.1.id', 'Duplicate cell'],
    'stack-ends': [{ items: [{ id: 'dup' }, { id: 'dup' }] }, 'items.1.id', 'Duplicate cell'],
    'circle-contain': [{ outset: 1 }, 'outset', 'not both'],
    'sector-elliptic': [{ innerRadius: { x: 0, y: 3 } }, 'innerRadius.x', 'expected number to be >0'],
    'sector-reference': [{ innerRadius: 2 }, 'innerRadius', 'expected 0'],
    'legend-ramp': [
      {
        content: {
          kind: 'ramp',
          sample: { type: 'node', position: [0, 0] },
          ticks: [
            { key: 'a', offset: 1 },
            { key: 'b', offset: 0 },
          ],
        },
      },
      'content.ticks.1.offset',
      'non-decreasing',
    ],
    'array-count': [{ cellIdMode: 'index' }, 'id', 'requires an Array id'],
    'matrix-data': [{ data: [[1], [2, 3]] }, 'data.1', 'same number of columns'],
    'tree-leaf': [{ root: { id: 'dup', children: [{ id: 'dup' }] } }, 'root.children.0.id', 'Duplicate tree'],
    'chain-bend': [{ layout: { branchAlign: { branch: 2 } } }, 'items.1.layout.branchAlign', 'out of range'],
    'sector-ring': [{ innerRadius: 16 }, 'innerRadius', 'cannot exceed'],
    'arc-open': [{ endAngle: 120 }, 'endAngle', 'Unrecognized key'],
    'legend-wrap': [
      {
        content: {
          kind: 'items',
          items: [
            { key: 'a', sample: { type: 'node', position: [0, 0] } },
            { key: 'a', sample: { type: 'node', position: [1, 1] } },
          ],
        },
      },
      'content.items.1.key',
      'Duplicate Legend',
    ],
    'axes-bare': [
      {
        x: {
          extent: 80,
          ticks: { source: { kind: 'values', values: [1, 2] }, labels: { entries: [{ value: 5, text: '5' }] } },
        },
      },
      'x.ticks.labels.entries.0.value',
      'emitted tick',
    ],
    'array-strings': [{ index: { labels: ['X'] } }, 'index.labels', 'direct cell count'],
    'matrix-counts': [{ items: [['X']] }, 'items', 'expected never'],
    'chain-branches': [
      { skeleton: { items: [{ branches: [['x'], ['y']] }, 'z'] } },
      'skeleton.items.0',
      'adjacent cells',
    ],
    'tree-recursive': [{ root: { content: 'r', connection: false } }, 'root.connection', 'expected never'],
    'functionBlock-sections': [{ sectionIds: { body: 'shadow' } }, 'sectionIds.body', 'body.sections'],
    'typeBlock-alias': [{ attributes: ['x'] }, 'attributes', '"attributes"'],
    'classBlock-bare': [{ sectionOrder: ['methods', 'methods'] }, 'sectionOrder', 'Duplicate section'],
  };
  for (const [id, [patch, path, reason]] of Object.entries(invalid)) {
    const suite = suites.find(s => s.cases.some(c => c.id === id))!;
    const item = suite.cases.find(c => c.id === id)!;
    const answer = { ...item.expected, ...patch };
    const score = suite.grade(item, JSON.stringify(answer));
    expect(score.schemaValid, id).toBe(false);
    expect(
      score.diagnostics.some(line => line.startsWith(path + ': ') && line.includes(reason)),
      id + ': ' + score.diagnostics.join('; '),
    ).toBe(true);
  }
});

// 只在给定语义位置查找，不把另一个方向、路由或图例形态的同名枚举当成见证。
it('判分能区分方向、路由和对齐策略', () => {
  function choices(schema: ZodType, paths: Array<string>, options: ReadonlyArray<string>, kind?: string) {
    const suite = bySchema.get(schema)!;
    const observed = new Set<string>();
    for (const item of suite.cases) {
      const content = item.expected.content;
      if (kind && (!isJsonObject(content) || content.kind !== kind)) continue;
      for (const path of paths) {
        for (const { value, prefix } of select(item.expected, path.split('.'))) {
          if (typeof value !== 'string') continue;
          const score = suite.grade(item, JSON.stringify(item.expected));
          expect(score.success).toBe(true);
          expect(score.checks).toContainEqual(expect.objectContaining({ path: prefix, kind: 'value', passed: true }));
          if (observed.has(value)) continue;
          // 仅换这个属性，且要求至少一种替换仍合法，避免把校验失败当成模型选错语义。
          const parts = path.split('.');
          const field = parts.pop()!;
          const answer = structuredClone(item.expected);
          const parent = select(answer, parts).find(p => p.prefix + '.' + field === prefix)?.value;
          if (!isJsonObject(parent)) throw Error(prefix);
          for (const other of options) {
            if (other === value) continue;
            parent[field] = other;
            const wrong = suite.grade(item, JSON.stringify(answer));
            if (!wrong.schemaValid) continue;
            expect(wrong.success, prefix).toBe(false);
            expect(wrong.checks).toContainEqual(
              expect.objectContaining({ path: prefix, kind: 'value', passed: false }),
            );
            observed.add(value);
            break;
          }
        }
      }
    }
    expect(
      [...options].filter(value => !observed.has(value)),
      paths.join(' / '),
    ).toEqual([]);
  }
  choices(ribbon.RibbonSchema, ['curve'], Object.values(ribbon.RibbonCurve));
  choices(ribbon.RibbonSchema, ['via.*.curve', 'end.curve'], Object.values(ribbon.RibbonSegmentCurve));
  choices(ribbon.RibbonSchema, ['align'], Object.values(ribbon.RibbonAlignment));
  choices(ribbon.RibbonSchema, ['crossSection'], Object.values(ribbon.RibbonCrossSection));
  choices(ribbon.RibbonSchema, ['strokeSides'], Object.values(ribbon.RibbonStrokeSides));
  choices(ribbon.RibbonSchema, ['width.interpolation'], Object.values(ribbon.RibbonWidthInterpolation));
  choices(ribbon.RibbonSchema, ['start.cap.side', 'end.cap.side'], Object.values(ribbon.RibbonArcSide));
  choices(ribbon.RibbonSchema, ['end.cap.bend'], Object.values(ribbon.RibbonArcBend));
  choices(ribbon.RibbonSchema, ['end.cap.sweep'], Object.values(ribbon.RibbonArcSweep));
  choices(ribbon.RibbonSchema, ['end.cap.tip'], Object.values(ribbon.RibbonArrowTip));
  choices(ribbon.RibbonSchema, ['label.side', 'label.*.side'], Object.values(ribbon.RibbonLabelSide));
  choices(ribbon.RibbonSchema, ['label.rotate', 'label.*.rotate'], Object.values(ribbon.RibbonLabelRotate));
  choices(presentation.GridSchema, ['border.order'], Object.values(presentation.GridBorderOrder));
  choices(shape.ArcSchema, ['closed'], shape.ArcSchema.options[0].shape.closed.unwrap().options);
  choices(shape.CircleSchema, ['closed'], shape.CircleSchema.options[0].shape.closed.unwrap().options);
  choices(shape.CircleSchema, ['fit'], shape.CircleSchema.options[3].shape.fit.unwrap().options);
  choices(shape.EllipseSchema, ['closed'], shape.EllipseSchema.options[0].shape.closed.unwrap().options);
  choices(collection.ArraySchema, ['layout.direction'], ArrayLayoutSchema.shape.direction.unwrap().options);
  choices(collection.ArraySchema, ['cellIdMode'], Object.values(collection.ArrayCellIdMode));
  choices(collection.ChainSchema, ['layout.direction'], ChainLayoutSchema.shape.direction.unwrap().options);
  choices(
    collection.ChainSchema,
    ['layout.spacing', 'items.*.layout.spacing'],
    ChainLayoutSchema.shape.spacing.unwrap().options,
  );
  const axis = presentation.AxesSchema.shape.x.shape;
  const ticks = axis.ticks.unwrap().options[1].shape;
  const axes = (path: string, options: ReadonlyArray<string>) =>
    choices(presentation.AxesSchema, ['x.' + path, 'y.' + path], options);
  axes('line.arrows', axis.line.unwrap().options[1].shape.arrows.unwrap().options);
  axes('ticks.side', ticks.side.unwrap().options);
  axes('ticks.source.extent', ticks.source.options[0].shape.extent.unwrap().options);
  axes('label.end', axis.label.unwrap().options[2].shape.end.unwrap().options);
  const items = LegendItemsContentSchema.shape;
  choices(presentation.LegendSchema, ['content.direction'], items.direction.unwrap().options, 'items');
  choices(
    presentation.LegendSchema,
    ['content.direction'],
    LegendRampContentSchema.shape.direction.unwrap().options,
    'ramp',
  );
  choices(presentation.LegendSchema, ['content.wrap'], items.wrap.unwrap().options, 'items');
  choices(presentation.LegendSchema, ['content.sampleAlign'], items.sampleAlign.unwrap().options, 'items');
  choices(presentation.LegendSchema, ['contentAlign'], presentation.LegendSchema.shape.contentAlign.unwrap().options);
  choices(
    collection.ChainSchema,
    ['layout.branchAlign', 'items.*.layout.branchAlign'],
    ChainLayoutSchema.shape.branchAlign.unwrap().options[0].options,
  );
  choices(
    collection.ChainSchema,
    ['layout.justify', 'items.*.layout.justify'],
    ChainLayoutSchema.shape.justify.unwrap().options,
  );
  const [chainDirect, chainSingle, chainDouble] = ChainConnectionSchema.options;
  const [treeDirect, treeDouble] = collection.TreeSchema.shape.defaultConnection.unwrap().options[1].options;
  choices(
    collection.ChainSchema,
    ['defaultConnection.route', 'items.*.defaultConnection.route'],
    [
      ...chainDirect.shape.route.unwrap().options,
      ...chainSingle.shape.route.options,
      ...chainDouble.shape.route.options,
    ],
  );
  choices(
    collection.TreeSchema,
    ['defaultConnection.route', 'root.children.*.connection.route'],
    [...treeDirect.shape.route.unwrap().options, ...treeDouble.shape.route.options],
  );
  choices(collection.TreeSchema, ['layout.direction'], TreeLayoutSchema.shape.direction.unwrap().options);
  choices(collection.QueueSchema, ['layout.direction'], QueueLayoutSchema.shape.direction.unwrap().options);
  choices(collection.StackSchema, ['layout.direction'], StackLayoutSchema.shape.direction.unwrap().options);
});
