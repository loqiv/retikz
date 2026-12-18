import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import type { IRComposite } from '../../src';
import { ChildSchema, CompositeBaseSchema, defineComposite, resolveCompositeRegistry } from '../../src';
import { bindComposite, resolveComposite } from '../../src/resolve';

const source = (overrides: Record<string, unknown> = {}): IRComposite => ({
  namespace: 'test',
  type: 'box',
  value: 3,
  ...overrides,
});

const expandDefinition = defineComposite({
  namespace: 'test',
  type: 'box',
  schema: CompositeBaseSchema.extend({
    namespace: literal('test'),
    type: literal('box'),
    value: number(),
  }),
  prepare: ir => ir,
  layout: () => ({
    kind: 'layout',
    layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
  }),
  compose: ir => ({ children: [{ type: 'node', position: [ir.value, 0] }] }),
});

const layoutDefinition = defineComposite({
  namespace: 'test',
  type: 'layout',
  schema: CompositeBaseSchema.extend({
    namespace: literal('test'),
    type: literal('layout'),
    value: number(),
  }),
  artifactSchema: strictObject({ value: number() }),
  prepare: ir => ir,
  layout: () => ({
    kind: 'layout',
    layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
  }),
  compose: ir => ({ children: [], artifact: { value: ir.value } }),
});

describe('resolveComposite', () => {
  const panel = defineComposite({
    ...expandDefinition,
    schema: expandDefinition.schema.extend({ child: ChildSchema }),
  });
  const registry = resolveCompositeRegistry([panel]);
  const parse = (data: unknown, compilation?: object) => {
    const binding = bindComposite(source({ child: source({ data }) }), registry);
    if (binding.kind === 'unregistered') throw new Error('expected registered binding');
    const { ir } = resolveComposite(binding, ['children', 0], compilation);
    return (ir as { child: { data: unknown } }).child.data;
  };

  it('只在单次编译内复用已验证的开放字段，不复用领域解析结果', () => {
    const data = { array: [1, 2] };
    const compilation = {};
    expect(parse(data)).not.toBe(data);
    expect(parse(data, compilation)).toBe(data);
    expect(parse(data.array, compilation)).toBe(data.array);
    expect(parse(data)).not.toBe(data);
    data.array.push(Infinity);
    expect(() => parse(data, {})).toThrow(/children\[0\]/u);
    expect(() => parse({ nested: [undefined] }, compilation)).toThrow(/children\[0\]/u);
  });

  it('编译借用不重复读取访问器，错误路径与独立解析一致', () => {
    let reads = 0;
    const data = {
      get x() {
        return ++reads;
      },
      nested: [{ invalid: NaN }],
    };
    const message = (compilation?: object) => {
      try {
        parse(data, compilation);
      } catch (error) {
        return String(error);
      }
      throw new Error('expected invalid nested value');
    };
    const expected = message();
    reads = 0;
    expect(message({})).toBe(expected);
    expect(reads).toBe(1);
  });

  it('点号拼接相同但字段不同的组合仍视为未注册', () => {
    const definition = defineComposite({
      namespace: 'a.b',
      type: 'c',
      schema: CompositeBaseSchema.extend({ namespace: literal('a.b'), type: literal('c') }),
      prepare: () => undefined,
      layout: () => ({
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      }),
      compose: () => ({ children: [] }),
    });

    expect(bindComposite({ namespace: 'a', type: 'b.c' }, resolveCompositeRegistry([definition]))).toEqual({
      kind: 'unregistered',
      key: 'a.b.c',
    });
  });

  it('当组合未注册时返回规范提供者键', () => {
    expect(bindComposite(source(), new Map())).toEqual({
      kind: 'unregistered',
      key: 'test.box',
    });
  });

  it('绑定并解析一次组合', () => {
    const binding = bindComposite(source(), resolveCompositeRegistry([expandDefinition]));
    if (binding.kind === 'unregistered') throw new Error('expected registered binding');

    const resolution = resolveComposite(binding, ['children', 0]);

    expect(resolution).toMatchObject({ kind: 'compile', key: 'test.box', ir: source() });

    expect(resolution.prepare).toBe(expandDefinition.prepare);
    expect(resolution.layout).toBe(expandDefinition.layout);
    expect(resolution.compose).toBe(expandDefinition.compose);
    expect(resolution).not.toHaveProperty('compile');
  });

  it('将布局感知组合与其产物 schema 绑定', () => {
    const binding = bindComposite(source({ type: 'layout' }), resolveCompositeRegistry([layoutDefinition]));
    if (binding.kind === 'unregistered') throw new Error('expected registered binding');

    const resolution = resolveComposite(binding, ['children', 0]);

    expect(resolution).toMatchObject({ kind: 'compile', key: 'test.layout', ir: source({ type: 'layout' }) });

    expect(resolution.artifactSchema).toBe(layoutDefinition.artifactSchema);
  });

  it('当负载解析失败时报告提供者键和 IR 定位器', () => {
    const binding = bindComposite(source({ value: 'invalid' }), resolveCompositeRegistry([expandDefinition]));
    if (binding.kind === 'unregistered') throw new Error('expected registered binding');

    expect(() => resolveComposite(binding, ['children', 2])).toThrow(
      /composite 'test\.box' failed payload validation at children\[2\]/u,
    );
  });
});
