import { createBoundaryStore } from '@retikz/core';
import type { BoundaryStore, NodeCompileContext } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import { composeScopeTransform } from '../../../../core/src/compile/_shared';
import { evaluateBoundaryPoint, projectLayoutWithTransform } from '../../../../core/src/compile/boundary';
import { layoutNode } from '../../../../core/src/compile/node/layout';
import { createPositionEvaluateContext } from '../../../../core/src/compile/reference';
import { resolveBoundaryRegistry, resolvePatternRegistry, resolveShapeRegistry } from '../../../../core/src/providers';
import { resolveNode } from '../../../../core/src/resolve';

const measureText = (): { width: number; height: number; ascent: number } => ({
  width: 10,
  height: 10,
  ascent: 8,
});

const layoutOf = (
  source: Parameters<typeof resolveNode>[0],
  shapes = resolveShapeRegistry(),
  context: Partial<NodeCompileContext> = {},
) => {
  const boundaries = resolveBoundaryRegistry();
  const resolution = resolveNode(source, {
    isInlineMathEnabled: false,
    scopeDefaults: {},
    shapeRegistry: shapes,
    boundaryRegistry: boundaries,
    patternRegistry: resolvePatternRegistry(),
    round: value => value,
    irPath: [],
    warn: () => {},
  });

  return {
    shape: resolution.shape,
    boundary: resolution.boundary,
    ...layoutNode(resolution, {
      measureText,
      positionContext: createPositionEvaluateContext({ lookupReference: () => undefined, positionDistance: 24 }),
      ...context,
    }).overall,
  };
};

describe('CompiledNodeLayout 边界/形状', () => {
  it('不同编译复用同一几何时分别派发锚点回退诊断，同一编译只派发一次', () => {
    const shapes = new Map(resolveShapeRegistry());
    shapes.set('rectangle', { ...shapes.get('rectangle')!, computeConnectionEnvelope: undefined });
    const layout = layoutOf({ type: 'node', position: [0, 0], boundary: 'circle' }, shapes);
    const firstStore = createBoundaryStore();
    const secondStore = createBoundaryStore();
    const firstWarning = vi.fn();
    const secondWarning = vi.fn();
    firstStore.getOrCreateState(layout.shape).warn = firstWarning;
    secondStore.getOrCreateState(layout.shape).warn = secondWarning;

    const first = firstStore.getOrCreateAnchor(layout, 'right');
    expect(firstStore.getOrCreateAnchor(layout, 'right')).toBe(first);
    const second = secondStore.getOrCreateAnchor(layout, 'right');

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(firstWarning).toHaveBeenCalledTimes(1);
    expect(secondWarning).toHaveBeenCalledTimes(1);
    expect(firstWarning.mock.calls[0][1]).toContain('falling back');
    expect(secondWarning.mock.calls[0][1]).toContain('falling back');
  });

  it('直接布局自身锚点时无缓存状态也能定位并保留回退诊断', () => {
    const shapes = new Map(resolveShapeRegistry());
    shapes.set('rectangle', { ...shapes.get('rectangle')!, computeConnectionEnvelope: undefined });
    const warn = vi.fn();
    const layout = layoutOf(
      {
        type: 'node',
        boundary: 'circle',
        position: { kind: 'anchor', target: { id: 'target' }, selfAnchor: 'right' },
      },
      shapes,
      {
        warn,
        irPath: ['children', 0],
        positionContext: createPositionEvaluateContext({
          positionDistance: 24,
          lookupReference: () => ({ state: 'resolved', geometry: { position: [100, 0] } }),
        }),
      },
    );
    expect(createBoundaryStore().getOrCreateAnchor(layout, 'right')).toEqual([100, 0]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][1]).toContain('falling back');
  });

  it('连接面消费上下文在布局投影和引用视图间共享缓存，并区分几何位置', () => {
    const shapes = new Map(resolveShapeRegistry());
    const rectangle = shapes.get('rectangle')!;
    const envelope = vi.fn(() => ({ halfWidth: 30, halfHeight: 30 }));
    shapes.set('rectangle', { ...rectangle, computeConnectionEnvelope: envelope });
    const layout = layoutOf({ type: 'node', position: [0, 0], boundary: 'circle' }, shapes);
    const context = createBoundaryStore();
    const projected = projectLayoutWithTransform(layout, composeScopeTransform([]));
    const first = evaluateBoundaryPoint(layout, [100, 0], {
      boundary: 'circle',
      state: context.getOrCreateState(layout.shape),
    });
    expect(
      evaluateBoundaryPoint(projected, [100, 0], {
        boundary: 'circle',
        state: context.getOrCreateState(projected.shape),
      }),
    ).toEqual(first);
    expect(envelope).toHaveBeenCalledTimes(1);

    const moved = projectLayoutWithTransform(layout, composeScopeTransform([{ kind: 'translate', x: 10, y: 0 }]));
    expect(
      evaluateBoundaryPoint(moved, [100, 0], {
        boundary: 'circle',
        state: context.getOrCreateState(moved.shape),
      })[0],
    ).toBe(first[0] + 10);
    // 纯平移投影走快路径不附加 projected，按平移后几何独立缓存
    expect(envelope).toHaveBeenCalledTimes(2);

    // 局部几何本身发生变化时，连接面缓存必须按几何区分并重新计算
    const shiftedLocal = {
      ...layout,
      geometry: {
        ...layout.geometry,
        rect: { ...layout.geometry.rect, x: layout.geometry.rect.x + 20 },
      },
    };
    expect(
      evaluateBoundaryPoint(shiftedLocal, [100, 0], {
        boundary: 'circle',
        state: context.getOrCreateState(shiftedLocal.shape),
      })[0],
    ).toBe(first[0] + 20);
    expect(envelope).toHaveBeenCalledTimes(3);
  });

  it('同一节点变换后的 tight fallback 警告只发一次，不同编译上下文独立', () => {
    const shapes = new Map(resolveShapeRegistry());
    shapes.set('rectangle', { ...shapes.get('rectangle')!, computeConnectionEnvelope: undefined });
    const layout = layoutOf({ type: 'node', position: [0, 0], boundary: 'circle' }, shapes);
    const warn = vi.fn();
    const context = createBoundaryStore();
    context.getOrCreateState(layout.shape).warn = warn;
    const moved = projectLayoutWithTransform(layout, composeScopeTransform([{ kind: 'translate', x: 10, y: 0 }]));
    evaluateBoundaryPoint(layout, [100, 0], {
      boundary: 'circle',
      state: context.getOrCreateState(layout.shape),
    });
    evaluateBoundaryPoint(moved, [100, 0], {
      boundary: 'circle',
      state: context.getOrCreateState(moved.shape),
    });
    expect(warn).toHaveBeenCalledTimes(1);

    const another = createBoundaryStore();
    another.getOrCreateState(layout.shape).warn = warn;
    evaluateBoundaryPoint(layout, [100, 0], {
      boundary: 'circle',
      state: another.getOrCreateState(layout.shape),
    });
    expect(warn).toHaveBeenCalledTimes(2);
  });
  it('未指定 boundary 时 layout.boundary 为 undefined，shapes 指向传入注册表', () => {
    const shapes = resolveShapeRegistry();
    const layout = layoutOf({ type: 'node', id: 'a', shape: 'rectangle', position: [0, 0] }, shapes);

    expect(layout.boundary.definition).toBe(layout.shape.definition);
    expect(layout.shape.definition).toBe(shapes.get('rectangle'));
  });

  it('IR node.boundary = "circle" 时 layout.boundary 携带该值', () => {
    const shapes = resolveShapeRegistry();
    const layout = layoutOf(
      { type: 'node', id: 'a', shape: 'rectangle', boundary: 'circle', position: [0, 0] },
      shapes,
    );

    expect(layout.boundary.name).toBe('circle');
    expect(layout.shape.definition).toBe(shapes.get('rectangle'));
  });

  it('不传 shapes 时 layout 使用 builtin rectangle definition', () => {
    const layout = layoutOf({ type: 'node', id: 'a', position: [0, 0] });

    expect(layout.shape.definition.name).toBe('rectangle');
  });

  it('传入自定义注册表时 layout 使用该表的 rectangle definition', () => {
    const customShapes = resolveShapeRegistry();
    const layout = layoutOf({ type: 'node', id: 'a', position: [0, 0] }, customShapes);

    expect(layout.shape.definition).toBe(customShapes.get('rectangle'));
  });

  it('解析后的默认边界直接驱动锚点及裁剪，无需布局解析器', () => {
    const layout = layoutOf({
      type: 'node',
      id: 'circle-boundary',
      shape: 'rectangle',
      boundary: 'circle',
      position: [0, 0],
      layout: { minimumSize: { width: 40, height: 20 } },
    });
    const toward = [100, 0] as [number, number];
    const clipped = evaluateBoundaryPoint(layout, toward, undefined);

    expect(clipped[0]).toBeGreaterThan(layout.geometry.rect.x + layout.geometry.rect.width / 2);
    expect(createBoundaryStore().getOrCreateAnchor(layout, 'right', undefined)).toEqual(clipped);
  });

  it('BoundaryStore 公开契约保持向后兼容，实现方与单参数 map 消费方均保持原语义', () => {
    const delegate = createBoundaryStore();
    const minimalStore: BoundaryStore = {
      getOrCreateState: shape => delegate.getOrCreateState(shape),
      getOrCreateAnchor: (geometry, anchor, boundary, canonicalBoundary, context) =>
        delegate.getOrCreateAnchor(geometry, anchor, boundary, canonicalBoundary, context),
    };
    const layout = layoutOf({ type: 'node', id: 'a', position: [0, 0] });
    expect(minimalStore.getOrCreateAnchor(layout, 'right')).toEqual(delegate.getOrCreateAnchor(layout, 'right'));

    // 消费方通过 Array.prototype.map(store.getOrCreateState) 传入 (shape, index, array) 仍须返回共享状态引用
    const shapes = new Map(resolveShapeRegistry());
    shapes.set('rectangle', { ...shapes.get('rectangle')!, computeConnectionEnvelope: undefined });
    const fallbackLayout = layoutOf({ type: 'node', position: [0, 0], boundary: 'circle' }, shapes);
    const store = createBoundaryStore();
    const warn = vi.fn();
    const [state] = [fallbackLayout.shape].map(store.getOrCreateState);
    expect(state).toBe(store.getOrCreateState(fallbackLayout.shape));
    state.warn = warn;
    store.getOrCreateAnchor(fallbackLayout, 'right');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('静默锚点或包络查询命中缓存后，后续正式诊断出口仍能补发，且清空手动缓存后无误报', () => {
    const shapes = new Map(resolveShapeRegistry());
    shapes.set('rectangle', { ...shapes.get('rectangle')!, computeConnectionEnvelope: undefined });
    const layout = layoutOf({ type: 'node', position: [0, 0], boundary: 'circle' }, shapes);

    // 1. 无 context 静默查询后，再以正式出口查询同一锚点
    const sameAnchorStore = createBoundaryStore();
    const sameAnchorWarn = vi.fn();
    sameAnchorStore.getOrCreateAnchor(layout, 'right');
    sameAnchorStore.getOrCreateAnchor(layout, 'right', undefined, undefined, { warn: sameAnchorWarn });
    expect(sameAnchorWarn).toHaveBeenCalledTimes(1);

    // 2. 无 context 静默查询后，再以正式出口查询不同方向锚点（命中 connectionEnvelopeCache）
    const diffAnchorStore = createBoundaryStore();
    const diffAnchorWarn = vi.fn();
    diffAnchorStore.getOrCreateAnchor(layout, 'right');
    diffAnchorStore.getOrCreateAnchor(layout, 'top', undefined, undefined, { warn: diffAnchorWarn });
    expect(diffAnchorWarn).toHaveBeenCalledTimes(1);

    // 3. 手动 connectionEnvelopeCache 清空后复用给具备包络能力的内置 rectangle，不产生误报
    const sharedCache = new Map();
    const warnAfterClear = vi.fn();
    evaluateBoundaryPoint(layout, [100, 0], {
      boundary: 'circle',
      state: { connectionEnvelopeCache: sharedCache },
    });
    sharedCache.clear();
    const builtinLayout = layoutOf({ type: 'node', position: [0, 0], boundary: 'circle' });
    evaluateBoundaryPoint(builtinLayout, [100, 0], {
      boundary: 'circle',
      state: { connectionEnvelopeCache: sharedCache, warn: warnAfterClear },
    });
    evaluateBoundaryPoint(builtinLayout, [0, 100], {
      boundary: 'circle',
      state: { connectionEnvelopeCache: sharedCache, warn: warnAfterClear },
    });
    expect(warnAfterClear).not.toHaveBeenCalled();
  });
});
