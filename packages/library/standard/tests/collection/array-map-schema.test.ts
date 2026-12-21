import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import { ArraySchema } from '../../src/collection/array/schema';
import { MapLayoutSchema, MapSchema } from '../../src/collection/map/schema';

const content = { type: 'node', position: [0, 0], text: 'a' };
const parseExternal = (schema: ZodType, source: unknown) => schema.safeParse(source);

describe('Array / Map Schema 契约', () => {
  it('默认将 Array 字符串视为内容，cellIdMode="string" 时校验派生 id 唯一性与非空白', () => {
    const base = { namespace: 'standard', type: 'array' };
    const items = ['A', 'A', '', '   ', { content: 'B', id: 'A' }];

    expect(ArraySchema.parse({ ...base, items }).cellIdMode).toBe('explicit');
    expect(ArraySchema.parse({ ...base, items: ['A'], cellIdMode: 'string' }).cellIdMode).toBe('string');

    for (const invalidItems of [[''], ['   '], ['A', 'A'], ['A', { content: 'B', id: 'A' }]]) {
      expect(ArraySchema.safeParse({ ...base, items: invalidItems, cellIdMode: 'string' }).success).toBe(false);
    }
    expect(
      ArraySchema.safeParse({
        ...base,
        items: [
          { content: 'A', id: 'same' },
          { content: 'B', id: 'same' },
        ],
      }).success,
    ).toBe(false);
  });

  it('dataExpand 仅允许配合 data 入口使用，并拒绝无效成员', () => {
    for (const [schema, source] of [
      [ArraySchema, { namespace: 'standard', type: 'array', data: [{ a: 1 }] }],
      [MapSchema, { namespace: 'standard', type: 'map', data: { value: { a: 1 } } }],
    ] as const) {
      expect(schema.parse(source).dataExpand).toBe(true);
      for (const dataExpand of [true, false, [], ['map'], ['array'], ['array', 'map'], ['map', 'map']]) {
        expect(schema.parse({ ...source, dataExpand }).dataExpand).toEqual(dataExpand);
      }

      const invalid = parseExternal(schema, { ...source, dataExpand: ['map', 'unknown'] });
      expect(invalid.success).toBe(false);
      if (!invalid.success) expect(JSON.stringify(invalid.error.issues)).toContain('dataExpand');
    }

    expect(ArraySchema.safeParse({ namespace: 'standard', type: 'array', items: [], dataExpand: false }).success).toBe(
      false,
    );
    expect(MapSchema.safeParse({ namespace: 'standard', type: 'map', entries: [], dataExpand: [] }).success).toBe(
      false,
    );
  });

  it('width="content" 仅允许用于 Array 整体与单格，Map 拒绝该取值', () => {
    const source = {
      namespace: 'standard',
      type: 'array',
      items: [{ content: 'A', layout: { width: 'content' } }],
      defaultCell: { layout: { width: 'content' } },
    };
    expect(ArraySchema.parse(source).defaultCell?.layout?.width).toBe('content');

    for (const defaultCell of [
      { layout: { width: 'content' } },
      { key: { layout: { width: 'content' } } },
      { value: { layout: { width: 'content' } } },
    ]) {
      expect(MapSchema.safeParse({ namespace: 'standard', type: 'map', entries: [], defaultCell }).success).toBe(false);
    }
    expect(
      MapSchema.safeParse({
        namespace: 'standard',
        type: 'map',
        entries: [{ key: { content: 'A', layout: { width: 'content' } }, value: 'B' }],
      }).success,
    ).toBe(false);
  });

  it('Map 重复单元 id 定位到冲突路径，保留稀疏角色覆盖与独立行列间距', () => {
    expect(MapLayoutSchema.parse({ gap: 0 }).gap).toBe(0);
    expect(MapLayoutSchema.parse({ gap: { row: 0, column: 4 } }).gap).toEqual({ row: 0, column: 4 });

    const duplicate = MapSchema.safeParse({
      namespace: 'standard',
      type: 'map',
      entries: [{ key: { id: 'same', content }, value: { id: 'same', content } }],
    });
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) expect(duplicate.error.issues[0].path).toEqual(['entries', 0, 'value', 'id']);

    const defaultCell = {
      style: { opacity: { fill: 0 } },
      layout: { width: 80 },
      key: { style: { fill: 'blue' }, layout: { width: 'auto' } },
      value: { style: { fill: 'none' }, layout: { height: 0 } },
    };
    const parsed = MapSchema.parse(
      JSON.parse(
        JSON.stringify({ namespace: 'standard', type: 'map', entries: [{ key: 'a', value: 'b' }], defaultCell }),
      ),
    );
    expect(parsed.defaultCell).toEqual(defaultCell);
    expect(parsed.layout).toBeUndefined();
    expect(MapSchema.safeParse({ namespace: 'standard', type: 'map', entries: [{ value: 'b' }] }).success).toBe(false);
  });
});
