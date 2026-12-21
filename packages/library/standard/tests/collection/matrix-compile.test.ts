import type { IRChild, LayoutProposal } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { intrinsicLayoutProposal } from '@retikz/layout';
import { describe, expect, it } from 'vitest';

import { arrayDefinition, mapDefinition } from '../../src/collection';
import { createMatrix, getMatrixCellId, matrixDefinition } from '../../src/collection/matrix';
import { compileMeasured } from '../helpers/compile-measured';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { sceneCellBounds, sceneNodeBounds, sceneNodes } from '../helpers/scene-geometry';
import { leafPrimitives, textsOf } from '../helpers/scene-primitives';

const base = { namespace: 'standard', type: 'matrix' } as const;

const compile = (child: IRChild) =>
  compileMeasured(child, {
    composites: [matrixDefinition, arrayDefinition, mapDefinition],
    clips: [pathClipDefinition],
    padding: 0,
  });

const compileWithProposal = (child: IRChild, proposal: LayoutProposal = intrinsicLayoutProposal('natural')) =>
  compileWithLayoutHarness(
    child,
    { composites: [arrayDefinition, mapDefinition, matrixDefinition], clips: [pathClipDefinition], padding: 0 },
    { proposal },
  );

describe('Matrix 编译、索引带与父分配契约', () => {
  it('骨架与显式格输出等价，行列坐标身份独立于标号', () => {
    const props = {
      id: 'm',
      cellIdMode: 'index' as const,
      index: { row: { start: 5 }, column: { labels: ['i', 'j'] } },
      defaultCell: { layout: { width: 30, height: 20 } },
    };
    const actual = compile(
      createMatrix({
        ...props,
        skeleton: {
          labels: [
            ['a', ''],
            ['a', 'b'],
          ],
        },
      }),
    );
    const expected = compile({
      ...base,
      ...props,
      items: [
        ['a', {}],
        ['a', 'b'],
      ],
    });

    expect(actual.scene).toEqual(expected.scene);
    expect(
      sceneNodes(actual.scene)
        .flatMap(node => (node.id === undefined ? [] : [node.id]))
        .filter(id => /^m-/.test(id)),
    ).toEqual(['m-0-0', 'm-0-1', 'm-1-0', 'm-1-1']);
    expect(getMatrixCellId('m', 2, 3)).toBe('m-2-3');
  });

  it('共享轨道按最大需求确定，固定小格不拉伸，空内容仅保留 padding', () => {
    const result = compile({
      ...base,
      id: 'm',
      cellIdMode: 'index',
      items: [
        [{ layout: { width: 10, height: 20 } }, {}],
        [{ layout: { width: 40, height: 30 } }, {}],
      ],
      layout: { gap: { row: 3, column: 5 } },
    });
    expect(sceneCellBounds(result.scene)).toEqual([
      { x: 0, y: 0, width: 10, height: 20 },
      { x: 45, y: 0, width: 16, height: 20 },
      { x: 0, y: 23, width: 40, height: 30 },
      { x: 45, y: 23, width: 16, height: 30 },
    ]);
    expect(textsOf(result.scene.primitives)).toHaveLength(0);
  });

  it('零轴不生成格子与索引，空标号不留空间，JSON 只解释格内结构', () => {
    for (const skeleton of [{ rows: 0, columns: 3 }, { rows: 2, columns: 0 }, { labels: [] }]) {
      const result = compile({ ...base, skeleton, index: true });
      expect(leafPrimitives(result.scene.primitives)).toEqual([]);
      expect(result.allocationBounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    }

    const props = { ...base, skeleton: { rows: 2, columns: 2 } };
    const plain = compile(props);
    for (const index of [{}, { row: { labels: ['', ''] }, column: { labels: ['', ''] } }]) {
      expect(compile({ ...props, index }).scene).toEqual(plain.scene);
    }

    const jsonMatrix = compile({
      ...base,
      id: 'm',
      cellIdMode: 'index',
      data: [[{ a: [1] }, null]],
      dataExpand: false,
    });
    expect(sceneCellBounds(jsonMatrix.scene)).toHaveLength(2);
    expect(textsOf(jsonMatrix.scene.primitives).map(p => p.lines.map(line => line.text).join('\n'))).toEqual([
      '{"a":[1]}',
      'null',
    ]);
  });

  it('索引带仅偏移对应轴，前后位置保持相同总尺寸', () => {
    const source = {
      ...base,
      id: 'm',
      cellIdMode: 'index' as const,
      skeleton: { rows: 2, columns: 2 },
      layout: { gap: { row: 3, column: 7 } },
      defaultCell: { layout: { width: 30, height: 20 } },
    };
    const plain = compile(source);
    const before = compile({ ...source, index: true });
    const after = compile({ ...source, index: { row: { position: 'after' }, column: { position: 'after' } } });

    expect(before.allocationBounds).toEqual(after.allocationBounds);
    expect(sceneCellBounds(after.scene)[0]).toEqual(sceneCellBounds(plain.scene)[0]);
    expect(sceneCellBounds(before.scene)[0].x).toBeGreaterThan(0);
    expect(sceneCellBounds(before.scene)[0].y).toBeGreaterThan(0);

    const rowOnly = compile({ ...source, index: { row: true } });
    expect(rowOnly.allocationBounds.height).toBe(plain.allocationBounds.height);
    expect(sceneCellBounds(rowOnly.scene)[0].y).toBe(0);

    const columnOnly = compile({ ...source, index: { column: true } });
    expect(columnOnly.allocationBounds.width).toBe(plain.allocationBounds.width);
    expect(sceneCellBounds(columnOnly.scene)[0].x).toBe(0);
  });

  it('空根保留标签，别名与生成身份经过变换共用同一单元格记录', () => {
    const empty = compile({
      ...base,
      skeleton: { rows: Number.MAX_SAFE_INTEGER, columns: 0 },
      label: { text: 'M', position: 'top' },
    });
    expect(textsOf(empty.scene.primitives).some(p => p.lines[0].text === 'M')).toBe(true);

    const result = compile({
      ...base,
      id: 'm',
      cellIdMode: 'index',
      items: [[{ id: 'named', content: 'A' }, { id: 'm-0-1' }]],
      transforms: [{ kind: 'translate', x: 7, y: 11 }],
      defaultCell: { layout: { width: 30, height: 20 } },
    });
    expect(sceneNodeBounds(result.scene, 'm-0-0')).toEqual({ x: 7, y: 11, width: 30, height: 20 });
    expect(sceneCellBounds(result.scene)).toHaveLength(2);
  });

  it('父级多余空间不拉伸单元格，小于所需轨道的父约束失败', () => {
    const source = {
      ...base,
      id: 'm',
      cellIdMode: 'index' as const,
      skeleton: { rows: 2, columns: 2 },
      layout: { gap: 2 },
      defaultCell: { layout: { width: 30, height: 20 } },
    };
    const result = compileWithProposal(source, {
      x: { kind: 'exact', value: 100 },
      y: { kind: 'range', min: 80, max: 100 },
    });
    expect(result.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 100, height: 80 });
    expect(sceneCellBounds(result.output.scene)).toEqual([
      { x: 0, y: 0, width: 30, height: 20 },
      { x: 32, y: 0, width: 30, height: 20 },
      { x: 0, y: 22, width: 30, height: 20 },
      { x: 32, y: 22, width: 30, height: 20 },
    ]);
    expect(() =>
      compileWithProposal(source, { x: { kind: 'exact', value: 20 }, y: { kind: 'exact', value: 80 } }),
    ).toThrow();
  });
});
