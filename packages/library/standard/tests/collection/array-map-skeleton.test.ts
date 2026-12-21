import type { IRChild } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import type { IRArray } from '../../src/collection';
import { arrayDefinition, ArraySchema, createArray, createMap, mapDefinition, MapSchema } from '../../src/collection';
import { compileMeasured } from '../helpers/compile-measured';
import { sceneNodes } from '../helpers/scene-geometry';
import { leafPrimitives, textsOf } from '../helpers/scene-primitives';

const compile = (child: IRChild) =>
  compileMeasured(child, { composites: [arrayDefinition, mapDefinition], clips: [pathClipDefinition], padding: 0 });

const listBase = { namespace: 'standard', type: 'array' } as const;
const mapBase = { namespace: 'standard', type: 'map' } as const;

describe('Array / Map 示意骨架 Source 与编译契约', () => {
  it('保留数量或符号骨架而不物化显式项，拒绝互斥入口与非法组合', () => {
    for (const skeleton of [{ count: 0 }, { count: 3 }, { labels: [] }, { labels: ['x₁', '', 'x₁'] }]) {
      const source = createArray({ skeleton });
      const parsed = ArraySchema.parse(JSON.parse(JSON.stringify(source)));
      expect(parsed.skeleton).toEqual(skeleton);
      expect(parsed).not.toHaveProperty('items');
    }

    const mapSource = createMap({ skeleton: { keys: ['k', '', 'k'] } });
    expect(MapSchema.parse(JSON.parse(JSON.stringify(mapSource))).skeleton).toEqual({ keys: ['k', '', 'k'] });
    expect(mapSource).not.toHaveProperty('entries');

    for (const skeleton of [{}, { count: 1, labels: ['x'] }, { count: Number.MAX_SAFE_INTEGER + 1 }]) {
      const parsed = ArraySchema.safeParse({ ...listBase, skeleton });
      expect(parsed.success).toBe(false);
      if (!parsed.success) expect(JSON.stringify(parsed.error.issues)).toContain('skeleton');
    }

    for (const fields of [
      { items: [] },
      { data: [] },
      { dataExpand: false },
      { cellIdMode: 'string' },
      { cellIdMode: 'index' },
    ]) {
      expect(ArraySchema.safeParse({ ...listBase, skeleton: { count: 0 }, ...fields }).success).toBe(false);
    }
    for (const fields of [{ entries: [] }, { data: {} }, { dataExpand: true }]) {
      expect(MapSchema.safeParse({ ...mapBase, skeleton: { keys: [] }, ...fields }).success).toBe(false);
    }
    expect(ArraySchema.parse({ ...listBase, id: 'v', cellIdMode: 'index', skeleton: { count: 1 } }).id).toBe('v');
  });

  it('格外标号长度匹配所有入口且与 start 互斥', () => {
    for (const source of [{ items: ['a', 'b'] }, { data: [1, 2] }, { skeleton: { labels: ['x', 'y'] } }]) {
      expect(ArraySchema.parse({ ...listBase, ...source, index: { labels: ['', 'i'] } }).index).toEqual({
        position: 'before',
        labels: ['', 'i'],
      });
      expect(ArraySchema.safeParse({ ...listBase, ...source, index: { labels: ['i'] } }).success).toBe(false);
      expect(ArraySchema.safeParse({ ...listBase, ...source, index: { labels: ['i', 'j'], start: 0 } }).success).toBe(
        false,
      );
    }
    expect(ArraySchema.safeParse({ ...listBase, skeleton: { count: 0 }, index: { labels: [] } }).success).toBe(true);
  });

  it.each(['row', 'column'] as const)('%s 方向空格与混合符号骨架和显式结构完全等价', direction => {
    const props = {
      ...listBase,
      id: 'vector',
      cellIdMode: 'index' as const,
      layout: { direction },
      defaultCell: { layout: { width: 40, height: 30, padding: 4 } },
      index: { labels: ['i', '', 'j'], position: 'after' as const },
    };

    for (const [skeleton, items] of [
      [{ count: 3 }, [{}, {}, {}]],
      [{ labels: ['x', '', 'x'] }, [{ content: 'x' }, {}, { content: 'x' }]],
    ] satisfies Array<[NonNullable<IRArray['skeleton']>, Array<{} | { content: string }>]>) {
      const actual = compile({ ...props, skeleton });
      const explicit = compile({ ...props, items });
      expect(actual.scene).toEqual(explicit.scene);
      expect(
        sceneNodes(actual.scene)
          .flatMap(node => (node.id === undefined ? [] : [node.id]))
          .filter(id => /^(?:values|vector|m)-/.test(id)),
      ).toEqual(['vector-0', 'vector-1', 'vector-2']);
    }
  });

  it('Map 骨架保留重复键与空值，无内容不产生文字图元，空骨架与全空标号不留空间', () => {
    const mapProps = {
      ...mapBase,
      defaultCell: {
        key: { layout: { width: 40 } },
        value: { style: { fill: 'blue' }, layout: { width: 60, height: 30 } },
      },
    };
    const actualMap = compile({ ...mapProps, skeleton: { keys: ['k', '', 'k'] } });
    expect(actualMap.scene).toEqual(
      compile({ ...mapProps, entries: ['k', '', 'k'].map(key => ({ key, value: {} })) }).scene,
    );
    expect(sceneNodes(actualMap.scene).some(node => node.id !== undefined)).toBe(false);

    for (const padding of [undefined, 0, 3]) {
      const emptyCell = compile({
        ...listBase,
        skeleton: { count: 1 },
        defaultCell: { style: { font: { size: 80 } }, layout: { padding } },
      });
      expect(textsOf(emptyCell.scene.primitives)).toHaveLength(0);
      const side = (padding ?? 8) * 2;
      expect(emptyCell.allocationBounds).toEqual({ x: 0, y: 0, width: side, height: side });
    }

    for (const child of [
      { ...listBase, skeleton: { count: 0 }, index: true },
      { ...listBase, skeleton: { labels: [] }, index: { labels: [] } },
      { ...mapBase, skeleton: { keys: [] } },
    ]) {
      const empty = compile(child);
      expect(leafPrimitives(empty.scene.primitives)).toEqual([]);
      expect(empty.allocationBounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    }

    const labelBase = {
      ...listBase,
      skeleton: { labels: ['x₁', '', 'x₁'] },
      defaultCell: { layout: { width: 40, height: 30 } },
    };
    const texts = (index: IRArray['index']) =>
      textsOf(compile({ ...labelBase, index }).scene.primitives).flatMap(node => node.lines.map(line => line.text));
    expect(texts({ start: 1 })).toEqual(['x₁', 'x₁', '1', '2', '3']);
    expect(texts({ labels: ['a', '', 'a'] })).toEqual(['x₁', 'x₁', 'a', 'a']);
    expect(compile({ ...labelBase, index: { labels: ['', '', ''] } }).scene).toEqual(
      compile({ ...labelBase, index: false }).scene,
    );
  });
});
