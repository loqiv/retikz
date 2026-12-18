import { resolveCoreProviderDependencies, NodeSchema, PathSchema, ScopePropertiesSchema } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import { expect, it } from 'vitest';
import { ZodObject, ZodDefault, ZodType, ZodUnion } from 'zod';

import { inspectSchemaEvalCoverage, isJsonObject } from '../../../../scripts/evals';
import * as block from '../src/block';
import * as collection from '../src/collection';
import * as presentation from '../src/presentation';
import * as shape from '../src/shape';
import { suites } from './suites';

const families = { shape, presentation, collection, block };
const bySchema = new Map(suites.map(s => [s.schema, s]));
const byType = new Map(
  suites.filter(s => s.cases[0].expected.namespace === 'standard').map(s => [s.cases[0].expected.type, s]),
);

it('keeps ids unique and ties each public registration to its own input', () => {
  const ids = suites.flatMap(s => s.cases.map(c => c.id));
  expect(new Set(ids).size).toBe(ids.length);
  expect(bySchema.size).toBe(suites.length);

  const types = new Set<string>();
  for (const api of [shape, presentation, collection]) {
    for (const [name, def] of Object.entries(api)) {
      if (!name.endsWith('Definition')) continue;
      if (!('schema' in def) || !('type' in def)) throw Error(name);
      expect(byType.get(def.type)?.schema, name).toBe(def.schema);
      types.add(def.type);
    }
  }
  for (const def of block.blockDefinitions) {
    expect(byType.get(def.type)?.schema).toBe(def.schema);
    types.add(def.type);
  }
  const resolved = resolveCoreProviderDependencies({ contributions: [block.codeEntityProviderContribution] });
  for (const root of block.codeEntityProviderContribution.roots) {
    if (root.capability !== 'composite') throw Error('Unexpected entity provider');
    const suite = byType.get(root.type);
    expect(suite, root.type).toBeDefined();
    expect(block.CodeEntitySchema.options).toContain(suite?.schema);
    const definition = resolved.composites?.find(d => d.namespace === root.namespace && d.type === root.type);
    expect(definition?.schema, root.type).toBe(suite?.schema);
    types.add(root.type);
  }
  expect(new Set(byType.keys())).toEqual(types);
});

// 只借用指定宿主的配置检查；不能用其他地方碰巧同形的对象占位。
const nested: Record<string, [ZodType, ...Array<string>]> = {
  GridLineSchema: [presentation.GridSchema, 'line'],
  GridLineDirectionSchema: [presentation.GridSchema, 'line', 'line.vertical', 'line.horizontal'],
  SurfaceBackgroundSchema: [presentation.SurfaceSchema, 'background'],
  SurfaceBorderSchema: [presentation.SurfaceSchema, 'border'],
  LegendItemsContentSchema: [presentation.LegendSchema, 'content'],
  LegendRampContentSchema: [presentation.LegendSchema, 'content'],
  LegendItemSchema: [presentation.LegendSchema, 'content.items.*'],
  LegendTickSchema: [presentation.LegendSchema, 'content.ticks.*'],
  ArrayCellDefaultSchema: [collection.ArraySchema, 'defaultCell'],
  ArrayCellSchema: [collection.ArraySchema, 'items.*'],
  ArrayCellLayoutSchema: [collection.ArraySchema, 'defaultCell.layout', 'items.*.layout'],
  ArrayIndexOptionsSchema: [collection.ArraySchema, 'index'],
  ArrayIndexStyleSchema: [collection.ArraySchema, 'index.style'],
  ArrayLayoutSchema: [collection.ArraySchema, 'layout'],
  ArraySkeletonSchema: [collection.ArraySchema, 'skeleton'],
  MapCellDefaultSchema: [collection.MapSchema, 'defaultCell'],
  MapEntrySchema: [collection.MapSchema, 'entries.*'],
  MapLayoutSchema: [collection.MapSchema, 'layout'],
  MapSkeletonSchema: [collection.MapSchema, 'skeleton'],
  MatrixAxisIndexSchema: [collection.MatrixSchema, 'index.row', 'index.column'],
  MatrixIndexSchema: [collection.MatrixSchema, 'index'],
  MatrixLayoutSchema: [collection.MatrixSchema, 'layout'],
  MatrixSkeletonSchema: [collection.MatrixSchema, 'skeleton'],
  ChainCellSchema: [collection.ChainSchema, 'items.*'],
  ChainConnectionSchema: [collection.ChainSchema, 'defaultConnection', 'items.*.defaultConnection'],
  ChainPathSchema: [collection.ChainSchema, 'defaultConnection.path'],
  ChainLayoutSchema: [collection.ChainSchema, 'layout'],
  ChainItemSchema: [collection.ChainSchema, 'items.*'],
  ChainParallelLayoutSchema: [collection.ChainSchema, 'items.*.layout'],
  ChainParallelSchema: [collection.ChainSchema, 'items.*'],
  ChainSkeletonSchema: [collection.ChainSchema, 'skeleton'],
  ChainSkeletonBranchSchema: [collection.ChainSchema, 'skeleton.items.*'],
  QueueLayoutSchema: [collection.QueueSchema, 'layout'],
  QueueSkeletonSchema: [collection.QueueSchema, 'skeleton'],
  QueueBorderSchema: [collection.QueueSchema, 'border'],
  StackLayoutSchema: [collection.StackSchema, 'layout'],
  StackSkeletonSchema: [collection.StackSchema, 'skeleton'],
  StackBorderSchema: [collection.StackSchema, 'border'],
  TreeItemSchema: [collection.TreeSchema, 'root.children.*'],
  TreeNodeSchema: [collection.TreeSchema, 'defaultNode', 'root.children.*.node'],
  TreeLayoutSchema: [collection.TreeSchema, 'layout'],
  TreeConnectionSchema: [collection.TreeSchema, 'defaultConnection', 'root.children.*.connection'],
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
  const fields = new Set<string>();
  const direct = new Set<string>();
  const pathHost =
    schema === collection.ChainPathSchema ||
    schema === collection.QueueBorderSchema ||
    schema === collection.StackBorderSchema;
  for (const option of variants) {
    if (!(option instanceof ZodType)) throw Error(name);
    const matches = samples.filter(value => option.safeParse(value).success);
    expect(matches.length, name).toBeGreaterThan(0);
    if (!(option instanceof ZodObject)) continue;
    for (const key of Object.keys(option.shape)) {
      if (pathHost && key !== 'style' && Object.hasOwn(PathSchema.shape, key)) continue;
      fields.add(key);
      if (matches.some(value => isJsonObject(value) && Object.hasOwn(value, key))) direct.add(key);
    }
  }
  expect(
    [...fields].filter(key => !direct.has(key)),
    name,
  ).toEqual([]);
}

const artifacts = new Set<ZodType>([
  presentation.LegendArtifactSchema,
  presentation.LegendItemsArtifactSchema,
  presentation.LegendRampArtifactSchema,
  presentation.LegendPlacedChildArtifactSchema,
]);

for (const [family, api] of Object.entries(families))
  for (const [name, schema] of Object.entries(api)) {
    if (!(schema instanceof ZodType) || artifacts.has(schema)) continue;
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
  if (type === 'axes') return /^\$\.[xy]\.(extent|line|grid|ticks(?:\.(?:source|labels))?)$/.test(path);
  if (type === 'grid') return ['$.bounds', '$.bounds.position', '$.line'].includes(path);
  if (type === 'legend') return path === '$.content';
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
        key = scope + ' ' + field + ' ' + entry.pointer.split('/').at(-1);
      } else if (entry.kind === 'property') {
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
          if (regions.has(suite.schema) && regionKeys.has(field)) continue;
          if (entities.has(suite.schema) && suite.schema !== block.ObjectBlockSchema && sectionKeys.has(field))
            continue;
          key = scope + ' ' + path;
        }
      } else continue;
      coverage.set(key, coverage.get(key) === true || entry.status === 'direct');
    }
  }
  expect([...coverage].filter(([, hit]) => !hit).map(([key]) => key)).toEqual([]);
}, 30000);

// JSON Schema 不能表达全部 refinement。用完整参考输入局部扰动，确认权威校验仍然参与判分。
it('拒绝几何冲突、非唯一键、非法引用及互斥输入', () => {
  const invalid: Record<string, Record<string, JsonValue>> = {
    'circle-contain': { outset: 1 },
    'sector-elliptic': { innerRadius: { x: 0, y: 3 } },
    'sector-reference': { innerRadius: 2 },
    'legend-ramp': {
      content: {
        kind: 'ramp',
        sample: { type: 'node', position: [0, 0] },
        ticks: [
          { key: 'a', offset: 1 },
          { key: 'b', offset: 0 },
        ],
      },
    },
    'array-count': { cellIdMode: 'index' },
    'matrix-data': { data: [[1], [2, 3]] },
    'tree-leaf': { root: { id: 'dup', children: [{ id: 'dup' }] } },
    'chain-bend': { layout: { branchAlign: { branch: 2 } } },
    'sector-ring': { innerRadius: 16 },
    'arc-open': { endAngle: 120 },
    'legend-wrap': {
      content: {
        kind: 'items',
        items: [
          { key: 'a', sample: { type: 'node', position: [0, 0] } },
          { key: 'a', sample: { type: 'node', position: [1, 1] } },
        ],
      },
    },
    'axes-bare': {
      x: {
        extent: 80,
        ticks: { source: { kind: 'values', values: [1, 2] }, labels: { entries: [{ value: 5, text: '5' }] } },
      },
    },
    'array-strings': { index: { labels: ['X'] } },
    'matrix-counts': { items: [['X']] },
    'chain-branches': { skeleton: { items: [{ branches: [['x'], ['y']] }, 'z'] } },
    'tree-recursive': { root: { content: 'r', connection: false } },
    'functionBlock-sections': { sectionIds: { body: 'shadow' } },
    'typeBlock-alias': { attributes: ['x'] },
    'classBlock-bare': { sectionOrder: ['methods', 'methods'] },
  };
  for (const [id, patch] of Object.entries(invalid)) {
    const suite = suites.find(s => s.cases.some(c => c.id === id))!;
    const item = suite.cases.find(c => c.id === id)!;
    expect(suite.grade(item, JSON.stringify({ ...item.expected, ...patch })).schemaValid, id).toBe(false);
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
  choices(presentation.GridSchema, ['border.order'], Object.values(presentation.GridBorderOrder));
  choices(shape.ArcSchema, ['close'], shape.ArcSchema.shape.close.unwrap().options);
  choices(shape.CircleSchema, ['closed'], shape.CircleSchema.options[0].shape.closed.unwrap().options);
  choices(shape.CircleSchema, ['fit'], shape.CircleSchema.options[3].shape.fit.unwrap().options);
  choices(shape.EllipseSchema, ['closed'], shape.EllipseSchema.options[0].shape.closed.unwrap().options);
  choices(collection.ArraySchema, ['layout.direction'], collection.ArrayLayoutSchema.shape.direction.unwrap().options);
  choices(collection.ArraySchema, ['cellIdMode'], Object.values(collection.ArrayCellIdMode));
  choices(collection.ChainSchema, ['layout.direction'], collection.ChainLayoutSchema.shape.direction.unwrap().options);
  choices(
    collection.ChainSchema,
    ['layout.spacing', 'items.*.layout.spacing'],
    collection.ChainLayoutSchema.shape.spacing.unwrap().options,
  );
  const axis = presentation.AxesSchema.shape.x.shape;
  const ticks = axis.ticks.unwrap().options[1].shape;
  const axes = (path: string, options: ReadonlyArray<string>) =>
    choices(presentation.AxesSchema, ['x.' + path, 'y.' + path], options);
  axes('line.arrows', axis.line.unwrap().options[1].shape.arrows.unwrap().options);
  axes('ticks.side', ticks.side.unwrap().options);
  axes('ticks.source.extent', ticks.source.options[0].shape.extent.unwrap().options);
  axes('label.end', axis.label.unwrap().options[2].shape.end.unwrap().options);
  const items = presentation.LegendItemsContentSchema.shape;
  choices(presentation.LegendSchema, ['content.direction'], items.direction.unwrap().options, 'items');
  choices(
    presentation.LegendSchema,
    ['content.direction'],
    presentation.LegendRampContentSchema.shape.direction.unwrap().options,
    'ramp',
  );
  choices(presentation.LegendSchema, ['content.wrap'], items.wrap.unwrap().options, 'items');
  choices(presentation.LegendSchema, ['content.sampleAlign'], items.sampleAlign.unwrap().options, 'items');
  choices(presentation.LegendSchema, ['contentAlign'], presentation.LegendSchema.shape.contentAlign.unwrap().options);
  choices(
    collection.ChainSchema,
    ['layout.branchAlign', 'items.*.layout.branchAlign'],
    collection.ChainLayoutSchema.shape.branchAlign.unwrap().options[0].options,
  );
  choices(
    collection.ChainSchema,
    ['layout.justify', 'items.*.layout.justify'],
    collection.ChainLayoutSchema.shape.justify.unwrap().options,
  );
  choices(
    collection.ChainSchema,
    ['defaultConnection.route', 'items.*.defaultConnection.route'],
    ['auto', 'straight', '-|', '|-', '-|-', '|-|'],
  );
  choices(
    collection.TreeSchema,
    ['defaultConnection.route', 'root.children.*.connection.route'],
    ['straight', '-|', '|-', '-|-', '|-|'],
  );
  choices(collection.TreeSchema, ['layout.direction'], collection.TreeLayoutSchema.shape.direction.unwrap().options);
  choices(collection.QueueSchema, ['layout.direction'], collection.QueueLayoutSchema.shape.direction.unwrap().options);
  choices(collection.StackSchema, ['layout.direction'], collection.StackLayoutSchema.shape.direction.unwrap().options);
});
