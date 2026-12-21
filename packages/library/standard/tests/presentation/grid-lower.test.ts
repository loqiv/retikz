import type { GroupPrimitive, IRPath, IRScope, ScenePrimitive } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, naturalLayoutProposal } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { createGrid, gridDefinition, lowerGrid } from '../../src/presentation';
import { compileTestResult } from '../helpers/compilation';
import { fullScopeProps } from '../helpers/scope-props';

const findGridGroup = (primitives: ReadonlyArray<ScenePrimitive>): GroupPrimitive | undefined => {
  for (const primitive of primitives) {
    if (primitive.type !== 'group') continue;
    if (primitive.children.some(child => child.type === 'path')) return primitive;

    const nested = findGridGroup(primitive.children);
    if (nested !== undefined) return nested;
  }

  return undefined;
};

const lowerGridChildren = (input: Parameters<typeof lowerGrid>[0]): Array<IRPath | IRScope> =>
  lowerGrid(input).children as Array<IRPath | IRScope>;

type LoweredChild = ReturnType<typeof lowerGridChildren>[number];

const firstStepPosition = (child: LoweredChild): unknown => {
  if (child.type !== 'path') throw new Error('expected a path');
  const step = child.children[0];
  return 'to' in step ? step.to : undefined;
};

describe('Grid 下沉与编译契约', () => {
  it.each([true, false])('小数端点保留格点索引与主线样式（includeBoundary=%s）', includeBoundary => {
    const children = lowerGridChildren(
      createGrid({
        bounds: { start: [0, 0], end: [0.3, 1] },
        line: { spacing: 0.1, includeBoundary, major: { every: 3, style: { strokeWidth: 4 } } },
      }),
    );
    expect(children.slice(0, 4).map(firstStepPosition)).toEqual([
      [0, 0],
      [0.1, 0],
      [0.2, 0],
      [0.3, 0],
    ]);
    expect(children[3]).toMatchObject({ type: 'path', style: { strokeWidth: 4 } });
  });

  it('将统一网格下沉为有序 Core 路径并标准化反向角点', () => {
    const ordered = lowerGridChildren(createGrid({ bounds: { start: [0, 0], end: [20, 10] } }));
    const reversed = lowerGridChildren(createGrid({ bounds: { start: [20, 0], end: [0, 10] }, line: { spacing: 10 } }));

    expect(reversed).toEqual(ordered);
    expect(ordered).toEqual([
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [0, 10] },
        ],
      },
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [10, 0] },
          { type: 'step', kind: 'line', to: [10, 10] },
        ],
      },
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [20, 0] },
          { type: 'step', kind: 'line', to: [20, 10] },
        ],
      },
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [20, 0] },
        ],
      },
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 10] },
          { type: 'step', kind: 'line', to: [20, 10] },
        ],
      },
    ]);
  });

  it('在单一根 Scope 上保留完整 Scope 属性，居中定位分配 Scope 保持匿名', () => {
    const cornerRoot = lowerGrid(
      createGrid({
        ...fullScopeProps,
        bounds: { start: [0, 0], end: [20, 10] },
      }),
    );
    expect(cornerRoot).toMatchObject({ type: 'scope', ...fullScopeProps });
    expect(cornerRoot.children).toHaveLength(5);
    expect(cornerRoot.children.every(child => child.id === undefined)).toBe(true);

    const centeredRoot = lowerGrid(
      createGrid({
        ...fullScopeProps,
        bounds: { position: [30, 20], width: 25, height: 15 },
        line: { spacing: 10 },
      }),
    );
    const allocationScope = centeredRoot.children[0];
    expect(centeredRoot).toMatchObject({ type: 'scope', ...fullScopeProps });
    expect(allocationScope).toMatchObject({
      type: 'scope',
      transforms: [{ kind: 'offset-translate', of: [30, 20] }],
    });
    expect(allocationScope).not.toHaveProperty('id');
    expect(allocationScope).not.toHaveProperty('meta');
    expect(allocationScope).not.toHaveProperty('clip');
  });

  it('应用分方向间距、线条样式与主线样式覆盖', () => {
    const lowered = lowerGridChildren(
      createGrid({
        bounds: { start: [0, 0], end: [25, 20] },
        line: {
          vertical: {
            spacing: 10,
            style: { stroke: '#94a3b8', strokeWidth: 0.75 },
            major: { every: 2, style: { strokeWidth: 2 } },
          },
          horizontal: {
            spacing: 5,
            style: { stroke: '#64748b', strokeWidth: 0.5 },
            major: { every: 2, style: { strokeWidth: 3 } },
          },
        },
      }),
    );

    expect(lowered).toHaveLength(8);
    expect(lowered.slice(0, 3).map(firstStepPosition)).toEqual([
      [0, 0],
      [10, 0],
      [20, 0],
    ]);
    expect(lowered.slice(3).map(firstStepPosition)).toEqual([
      [0, 0],
      [0, 5],
      [0, 10],
      [0, 15],
      [0, 20],
    ]);
    expect(lowered.map(path => (path.type === 'path' ? path.style?.strokeWidth : undefined))).toEqual([
      2, 0.75, 2, 3, 0.5, 3, 0.5, 3,
    ]);
  });

  it('禁用网格线时保留独立边框，且支持 behind/front 绘制顺序与线条延伸', () => {
    const borderOnly = lowerGridChildren(
      createGrid({
        bounds: { start: [0, 0], end: [20, 10] },
        line: false,
        border: { padding: 2, style: { stroke: '#64748b' } },
      }),
    );
    expect(borderOnly).toHaveLength(1);
    expect(borderOnly[0]).toMatchObject({ type: 'path', style: { stroke: '#64748b' } });

    const behind = lowerGridChildren(
      createGrid({
        bounds: { start: [0, 0], end: [10, 10] },
        line: { spacing: 10 },
        border: { padding: 2, order: 'behind', extendLines: true, style: { stroke: '#64748b' } },
      }),
    );
    expect(behind[0]).toMatchObject({
      type: 'path',
      style: { stroke: '#64748b' },
      children: [{ type: 'step', kind: 'rectangle', from: [-2, -2], to: [12, 12] }],
    });
    expect(behind[1]).toMatchObject({
      children: [
        { type: 'step', kind: 'move', to: [0, -2] },
        { type: 'step', kind: 'line', to: [0, 12] },
      ],
    });

    const front = lowerGridChildren(
      createGrid({
        bounds: { start: [0, 0], end: [10, 10] },
        line: { spacing: 10 },
        border: { padding: 2, order: 'front', extendLines: false, style: { stroke: '#64748b' } },
      }),
    );
    expect(front.at(-1)).toMatchObject({
      type: 'path',
      style: { stroke: '#64748b' },
      children: [{ type: 'step', kind: 'rectangle', from: [-2, -2], to: [12, 12] }],
    });
    expect(front[0]).toMatchObject({
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [0, 10] },
      ],
    });
  });

  it('居中边界默认以局部左上角为原点，显式 origin 对齐局部坐标，零尺寸生成有限退化路径', () => {
    const defaultOrigin = lowerGridChildren(
      createGrid({ bounds: { position: [30, 20], width: 25, height: 15 }, line: { spacing: 10 } }),
    )[0] as IRScope;
    const explicitOrigin = lowerGridChildren(
      createGrid({ bounds: { position: [30, 20], width: 25, height: 15 }, line: { spacing: 10, origin: 0 } }),
    )[0] as IRScope;

    expect(defaultOrigin.children[0]).toMatchObject({
      children: [
        { kind: 'move', to: [-12.5, -7.5] },
        { kind: 'line', to: [-12.5, 7.5] },
      ],
    });
    expect(explicitOrigin.children[0]).toMatchObject({
      children: [
        { kind: 'move', to: [-10, -7.5] },
        { kind: 'line', to: [-10, 7.5] },
      ],
    });

    const zeroWidth = lowerGridChildren(
      createGrid({ bounds: { position: [10, 5], width: 0, height: 10 }, line: { spacing: 10 } }),
    )[0] as IRScope;
    const zeroHeight = lowerGridChildren(
      createGrid({ bounds: { position: [10, 5], width: 20, height: 0 }, line: { spacing: 10 } }),
    )[0] as IRScope;

    expect(zeroWidth.children).toHaveLength(3);
    expect(zeroHeight.children).toHaveLength(4);
    for (const scope of [zeroWidth, zeroHeight]) {
      for (const child of scope.children) {
        if (child.type !== 'path') continue;
        for (const step of (child as IRPath).children) {
          if ('to' in step && Array.isArray(step.to)) expect(step.to.every(Number.isFinite)).toBe(true);
        }
      }
    }
  });

  it('插入边界线时不改变主线相对 origin 的格点索引', () => {
    const lowered = lowerGridChildren(
      createGrid({
        bounds: { start: [1, 0], end: [25, 10] },
        line: {
          spacing: 10,
          origin: 0,
          includeBoundary: true,
          style: { stroke: '#cbd5e1', strokeWidth: 0.5 },
          major: { every: 2, style: { strokeWidth: 2 } },
        },
      }),
    );

    expect(
      lowered.slice(0, 4).map(child => {
        if (child.type !== 'path') throw new Error('expected a path');
        return { strokeWidth: child.style?.strokeWidth, from: firstStepPosition(child) };
      }),
    ).toEqual([
      { strokeWidth: 0.5, from: [1, 0] },
      { strokeWidth: 0.5, from: [10, 0] },
      { strokeWidth: 2, from: [20, 0] },
      { strokeWidth: 0.5, from: [25, 0] },
    ]);
  });

  it('在 Core 中解析笛卡尔、递归极坐标中心以及未解析极坐标诊断', () => {
    const warnings: Array<string> = [];
    const polarScene = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          { type: 'node', id: 'anchor', position: [50, 40], text: 'anchor' },
          createGrid({
            bounds: {
              position: { origin: { origin: 'anchor', angle: 90, radius: 10 }, angle: 0, radius: 20 },
              width: 20,
              height: 10,
            },
            line: { spacing: 10 },
          }),
        ],
      },
      { composites: [gridDefinition], onWarn: warning => warnings.push(warning.code) },
    ).scene;
    expect(warnings).toEqual([]);
    expect(findGridGroup(polarScene.primitives)?.transforms).toEqual([{ kind: 'translate', x: 70, y: 50 }]);

    const missingWarnings: Array<string> = [];
    compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createGrid({
            bounds: { position: { origin: 'missing', angle: 0, radius: 20 }, width: 20, height: 10 },
            line: { spacing: 10 },
          }),
        ],
      },
      { composites: [gridDefinition], onWarn: warning => missingWarnings.push(warning.code) },
    );
    expect(missingWarnings).toContain('OFFSET_BASE_UNRESOLVED');
  });

  it('gridDefinition 的 contribution 测量在 x/y/both 轴均包含外框 padding', () => {
    const grid = createGrid({
      bounds: { start: [10, 20], end: [50, 45] },
      border: { padding: 5 },
    });
    const observed: Array<unknown> = [];
    const probeParent = defineComposite({
      namespace: 'grid-test',
      type: 'probe',
      schema: CompositeBaseSchema.extend({ namespace: literal('grid-test'), type: literal('probe') }),
      prepare: (_, ctx) => ctx.getOrCreateChild('grid', () => grid),
      layout: (child, _, ctx) => {
        for (const axis of ['x', 'y', 'both'] as const) {
          const measured = ctx.tryMeasureChild(child, naturalLayoutProposal, axis);
          if (measured.kind === 'failed') return ctx.raise(measured.failure);
          observed.push(measured.result);
        }
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: () => ({ children: [] }),
    });

    compileTestResult(
      { type: 'scene', version: 1, children: [{ namespace: 'grid-test', type: 'probe' }] },
      { composites: [probeParent, gridDefinition] },
    );

    expect(observed).toEqual([
      { axis: 'x', width: 50 },
      { axis: 'y', height: 35 },
      { axis: 'both', width: 50, height: 35 },
    ]);
  });

  it('未检查输入产生非有限格点索引时快速失败', () => {
    for (const bounds of [
      { start: [-1, -1] as [number, number], end: [1, 1] as [number, number] },
      { position: [0, 0] as [number, number], width: 2, height: 2 },
    ]) {
      expect(() =>
        lowerGridChildren({
          namespace: 'standard',
          type: 'grid',
          bounds,
          line: {
            vertical: { spacing: Number.MIN_VALUE, includeBoundary: false },
            horizontal: { spacing: Number.MIN_VALUE, includeBoundary: false },
          },
        }),
      ).toThrow(/finite safe integers/i);
    }
  });
});
