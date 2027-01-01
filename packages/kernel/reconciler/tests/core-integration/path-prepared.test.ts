import type {
  CompiledArrowEnd,
  IRPath,
  IRScene,
  IRStep,
  PathCompileContext,
  ScenePrimitive,
  IRPosition,
} from '@retikz/core';
import {
  compilePath,
  layoutPath,
  composeScopeTransform,
  defineMark,
  definePattern,
  defineArrow,
  resolvePath,
  RetikzCoreError,
  RetikzCoreErrorCode,
} from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import {
  buildSharedCompileEnv,
  compileScene,
  createCompileRuntime,
  createWorkspaceCompileState,
} from '../../src/execute';
import { flattenPrims } from '../helpers/flatten';

const fixture = (options: Parameters<typeof buildSharedCompileEnv>[0] = {}) => {
  const shared = buildSharedCompileEnv(options);
  const workspace = createWorkspaceCompileState(shared);
  const pointOfTarget = vi.fn(
    (target: Parameters<PathCompileContext['targetResolver']['pointOfTarget']>[0]): IRPosition | null =>
      Array.isArray(target) ? target : [30, 20],
  );
  const registerPaint = vi.fn(workspace.paintRegistry.register);
  const context: PathCompileContext = {
    ...shared.layout,
    ...shared.host,
    scopeChain: [],
    targetResolver: { pointOfTarget },
    boundaryStore: workspace.boundaryStore,
    registerPaint,
    onWarn: workspace.diagnosticCollector.collect,
    resolveTransform: composeScopeTransform,
  };
  const resolve = (input: IRPath) =>
    resolvePath(input, {
      ...shared.registries,
      ...shared.layout,
      isInlineMathEnabled: false,
      scopeDefaults: {},
      irPath: ['children', 0],
    });
  const input: IRPath = {
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: { id: 'a' } },
      { type: 'step', kind: 'line', to: { relative: [20, 10] } },
      { type: 'step', kind: 'line', to: { relativeAccumulate: [40, 20] } },
    ],
  };
  return { shared, workspace, context, pointOfTarget, registerPaint, resolve, input };
};

describe('Path prepared 复用', () => {
  it('完整命中跳过目标、布局与资源登记，并保留已有目标', () => {
    const f = fixture();
    const canon = f.resolve({ ...f.input, style: { fill: { kind: 'pattern', shape: 'lines' } } });
    const first = compilePath(canon, f.context);
    const before = JSON.stringify(first.emit);
    const resources = f.workspace.paintRegistry.getResources();
    expect(resources.length).toBeGreaterThan(0);
    const restored = createWorkspaceCompileState(f.shared);
    resources.forEach(resource => restored.paintRegistry.importResource(resource));
    const registerPaint = vi.fn(restored.paintRegistry.register);
    f.pointOfTarget.mockClear();
    const next = compilePath(canon, { ...f.context, registerPaint }, first);
    expect(next.emit).toBe(first.emit);
    expect(next.targetMap).toBe(first.targetMap);
    expect(next.layout).toBe(first.layout);
    expect(next.emit.overall).toBe(first.emit.overall);
    expect(next.layout.overall).toBe(first.layout.overall);
    expect(f.pointOfTarget).not.toHaveBeenCalled();
    expect(registerPaint).not.toHaveBeenCalled();
    expect(restored.paintRegistry.getResources()).toEqual(resources);
    expect(() => compilePath(canon, f.context, { emit: first.emit })).toThrow(/layout/);
    expect(() => compilePath(canon, f.context, { layout: first.layout })).toThrow(/targetMap/);
    expect(JSON.stringify(first.emit)).toBe(before);
  });

  it('目标复用保留相对坐标语义，并重新消费当前样式和步骤标签', () => {
    const f = fixture();
    const first = compilePath(f.resolve(f.input), f.context);
    const input: IRPath = {
      ...f.input,
      style: { stroke: 'red' },
      children: f.input.children.map(step => (step.kind === 'line' ? { ...step, label: { text: 'new' } } : step)),
    };
    const canon = f.resolve(input);
    const expected = compilePath(canon, f.context);
    f.pointOfTarget.mockClear();
    const next = compilePath(canon, f.context, { targetMap: first.targetMap });
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(next.emit.overall).not.toEqual(first.emit.overall);
    expect(next.targetMap).toBe(first.targetMap);
    expect(f.pointOfTarget).not.toHaveBeenCalled();
    expect(next.layout.overall).not.toBe(first.layout.overall);
  });

  it.each<Array<IRStep>>([
    [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'axis-line', axis: 'horizontal', to: [40, 0] },
      { type: 'step', kind: 'line', to: { relative: [10, 20] } },
    ],
    [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'smooth', points: [[10, 10], { relativeAccumulate: [10, 10] }, [50, 0]] },
      { type: 'step', kind: 'line', to: { relative: [10, 20] } },
    ],
    [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'rectangle', from: [0, 0], to: [50, 30] },
    ],
  ])('目标复用保持游标延迟目标与独立形状步骤', (...children) => {
    const f = fixture();
    const canon = f.resolve({ ...f.input, children });
    const first = compilePath(canon, f.context);
    f.pointOfTarget.mockClear();
    const next = compilePath(canon, f.context, { targetMap: first.targetMap });
    expect(next.emit.overall).toEqual(first.emit.overall);
    expect(f.pointOfTarget).not.toHaveBeenCalled();
  });

  it('null 与空 Map 都是已计算结果，完整命中不重复报告短路径', () => {
    const f = fixture();
    const canon = f.resolve({ type: 'path', children: [] });
    const onWarn = vi.fn();
    const context = { ...f.context, onWarn };
    const first = compilePath(canon, context);
    expect(first.targetMap.size).toBe(0);
    expect(first.layout.overall).toBeNull();
    expect(first.emit.overall).toBeNull();
    expect(onWarn).toHaveBeenCalledTimes(1);
    const reused = compilePath(canon, context, first);
    expect(reused.layout).toBe(first.layout);
    expect(reused.emit).toBe(first.emit);
    expect(reused.emit.overall).toBeNull();
    const partial = compilePath(canon, context, { targetMap: first.targetMap, layout: { geometry: null } });
    expect(partial.layout.overall).toBeNull();
    expect(partial.emit.overall).toBeNull();
    expect(onWarn).toHaveBeenCalledTimes(1);
    const emptyTargets = compilePath(canon, context, { targetMap: first.targetMap });
    expect(emptyTargets.targetMap).toBe(first.targetMap);
    expect(onWarn).toHaveBeenCalledTimes(2);
  });
});

describe('Path 原子阶段复用', () => {
  it('返回可回传的路径产物，几何复用后消费当前标签', () => {
    const f = fixture();
    const input = { ...f.input, label: { text: 'before', interrupt: false } };
    const first = compilePath(f.resolve(input), f.context);
    expect(first.layout.geometry).toBeDefined();
    expect(first.layout.overall).toBeDefined();
    expect(first.emit.overall).toBeDefined();
    const nextInput = { ...input, label: { text: 'after', interrupt: false } };
    const expected = compilePath(f.resolve(nextInput), f.context);
    const next = compilePath(f.resolve(nextInput), f.context, {
      targetMap: first.targetMap,
      layout: { geometry: first.layout.geometry, metrics: first.layout.metrics },
    });
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(next.layout.geometry).toBe(first.layout.geometry);
    expect(next.layout.metrics).toBe(first.layout.metrics);
    expect(JSON.stringify(next.emit)).toContain('after');
    expect(JSON.stringify(next.emit)).not.toContain('before');
  });

  it('路径变化时复用标签排版和局部绘制，重新放置并保持旧结果', () => {
    const f = fixture();
    const measureText = vi.fn(f.context.measureText);
    const context = { ...f.context, measureText };
    const input = { ...f.input, label: { text: 'label', interrupt: true } };
    const first = compilePath(f.resolve(input), context);
    const before = JSON.stringify(first);
    const nextInput = {
      ...input,
      children: [
        { type: 'step' as const, kind: 'move' as const, to: [0, 0] as IRPosition },
        { type: 'step' as const, kind: 'line' as const, to: [180, 60] as IRPosition },
      ],
    };
    const expected = compilePath(f.resolve(nextInput), context);
    measureText.mockClear();
    const previousLabel = first.layout.labels?.host?.[0];
    const previousEmit = first.emit.labels?.host?.[0];
    const next = compilePath(f.resolve(nextInput), context, {
      layout: { labels: { host: [{ measurement: previousLabel?.measurement }] } },
      emit: { labels: { host: [{ content: previousEmit?.content }] } },
    });
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(measureText).not.toHaveBeenCalled();
    expect(next.layout.labels?.host?.[0]?.measurement).toBe(previousLabel?.measurement);
    expect(next.emit.labels?.host?.[0]?.content).toBe(previousEmit?.content);
    expect(JSON.stringify(first)).toBe(before);
  });

  it('绘制外观变化可复用整体布局和主线几何', () => {
    const f = fixture();
    const first = compilePath(f.resolve({ ...f.input, label: { text: 'x', interrupt: true } }), f.context);
    const resolution = f.resolve({
      ...f.input,
      style: { stroke: 'red' },
      label: { text: 'x', interrupt: true },
    });
    const expected = compilePath(resolution, f.context);
    const measureText = vi.fn(f.context.measureText);
    const next = compilePath(
      resolution,
      { ...f.context, measureText },
      {
        targetMap: first.targetMap,
        layout: first.layout,
      },
    );
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(next.layout.overall).toBe(first.layout.overall);
    expect(next.layout.body).toBe(first.layout.body);
    expect(measureText).not.toHaveBeenCalled();
  });
});

describe('Path 局部图元缓存与隔离', () => {
  it('改写标记与倾斜标签的变换数组和成员不影响同一布局的再次绘制', () => {
    const { resolve, input, context } = fixture({
      marks: [
        defineMark({
          name: 'rotated',
          emit: () => [
            {
              type: 'group',
              transforms: [{ kind: 'rotate', degrees: 15 }],
              children: [{ type: 'rect', x: 0, y: 0, width: 5, height: 5, fill: 'blue' }],
            },
          ],
        }),
      ],
      lowerTex: () => ({
        width: 10,
        height: 10,
        depth: 0,
        paths: [
          {
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'line', to: [5, 5] },
            ],
            transforms: [{ kind: 'rotate', degrees: 20 }],
            fill: { kind: 'none' },
            stroke: { kind: 'currentColor' },
          },
        ],
      }),
    });
    const canon = resolve({
      ...input,
      marks: [{ shape: 'rotated', position: 1 }],
      label: { text: [{ segments: [{ tex: 'x' }] }], sloped: true },
    });
    const prepared = layoutPath(canon, context);
    const first = compilePath(canon, context, prepared);
    const expected = structuredClone(first.emit.overall);
    const host = first.emit.overall?.primitives[0];
    if (host?.type !== 'group') throw new Error('Expected a path group.');
    const rotations: Array<number> = [];
    for (const group of flattenPrims(host.children)) {
      if (group.type !== 'group' || !group.transforms) continue;
      const rotation = group.transforms.find(transform => transform.kind === 'rotate');
      if (!rotation) continue;
      rotations.push(rotation.degrees);
      rotation.degrees += 90;
      group.transforms.push({ kind: 'translate', x: 10, y: 20 });
    }
    // 标记和标签各自的放置旋转，以及自定义标记和公式字形的局部旋转。
    expect(rotations).toHaveLength(4);
    const next = compilePath(canon, context, prepared);
    expect(next.layout.overall).toBe(prepared.layout.overall);
    expect(next.emit.overall).toEqual(expected);
  });

  it('改写自定义标记内两端箭头的变换数组和成员不影响同一布局的再次绘制', () => {
    const arrow = (): CompiledArrowEnd => ({
      shape: 'normal',
      baseSize: 10,
      refX: 10,
      markerWidth: 5,
      markerHeight: 5,
      marker: [
        {
          type: 'group',
          transforms: [{ kind: 'rotate', degrees: 15 }],
          children: [{ type: 'rect', x: 0, y: 0, width: 5, height: 5, fill: { kind: 'contextStroke' }, opacity: 0.5 }],
        },
      ],
    });
    const { resolve, input, context } = fixture({
      marks: [
        defineMark({
          name: 'double-arrow',
          emit: () => [
            {
              type: 'path',
              commands: [
                { kind: 'move', to: [0, 5] },
                { kind: 'line', to: [10, 5] },
              ],
              stroke: 'blue',
              arrowStart: arrow(),
              arrowEnd: arrow(),
            },
          ],
        }),
      ],
    });
    const canon = resolve({ ...input, marks: [{ shape: 'double-arrow', position: 1, opacity: 0.4 }] });
    const prepared = layoutPath(canon, context);
    const first = compilePath(canon, context, prepared);
    const path = flattenPrims(first.emit.overall!.primitives).find(p => p.type === 'path' && p.arrowStart);
    if (path?.type !== 'path') throw new Error('Expected a path inside the mark.');
    for (const endpoint of [path.arrowStart, path.arrowEnd]) {
      const group = endpoint?.marker[0];
      if (group?.type !== 'group' || group.transforms?.[0]?.kind !== 'rotate')
        throw new Error('Expected a rotated arrow marker.');
      group.transforms[0].degrees = 105;
      group.transforms.push({ kind: 'translate', x: 10, y: 20 });
    }
    const next = compilePath(canon, context, prepared);
    expect(next.layout.overall).toBe(prepared.layout.overall);
    expect(next.emit.overall).toEqual(compilePath(canon, context).emit.overall);
    expect(flattenPrims(next.emit.overall!.primitives)).toContainEqual(
      expect.objectContaining({ type: 'path', arrowStart: arrow(), arrowEnd: arrow() }),
    );
  });

  it('改写输出图元的旋转角度不影响同一布局的再次绘制', () => {
    const { resolve, input, context } = fixture();
    const canon = resolve({ ...input, rotate: 30 });
    const first = compilePath(canon, context);
    const group = first.emit.overall?.primitives[0];
    if (group?.type !== 'group' || group.transforms?.[0]?.kind !== 'rotate')
      throw new Error('Expected a rotated group.');
    group.transforms[0].degrees = 90;

    const { layout, targetMap } = first;
    const next = compilePath(canon, context, { layout, targetMap });
    const redrawn = next.emit.overall?.primitives[0];
    if (redrawn?.type !== 'group') throw new Error('Expected a redrawn group.');
    expect(redrawn.transforms).not.toBe(group.transforms);
    expect(redrawn.transforms?.[0]).toMatchObject({ kind: 'rotate', degrees: 30 });
  });

  it('路径变化复用箭头与 mark 内容，恢复资源后更新放置并保留旧缓存', () => {
    const emitArrow = vi.fn<Parameters<typeof defineArrow>[0]['emit']>(context => [
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [10, 5] },
          { kind: 'line', to: [0, 10] },
        ],
        stroke: context.stroke,
        fill: context.fill,
      },
    ]);
    const emitMark = vi.fn<Parameters<typeof defineMark>[0]['emit']>(context => [
      { type: 'ellipse', cx: 5, cy: 5, rx: 3, ry: 3, fill: context.fill },
    ]);
    const f = fixture({
      arrows: [defineArrow({ name: 'cached-arrow', backX: 0, lineContactX: 0, emit: emitArrow })],
      marks: [defineMark({ name: 'cached-mark', emit: emitMark })],
    });
    const input: IRPath = {
      type: 'path',
      style: { stroke: 'blue', strokeWidth: 2 },
      arrow: { end: { shape: 'cached-arrow' } },
      marks: [{ position: 0.3, shape: 'cached-mark', fill: { kind: 'pattern', shape: 'lines' } }],
      label: { text: 'gap', interrupt: true },
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [180, 0] },
      ],
    };
    const first = compilePath(f.resolve(input), f.context);
    const before = JSON.stringify(first);
    const nextInput: IRPath = {
      ...input,
      style: { stroke: 'red', strokeWidth: 2 },
      children: [
        { type: 'step', kind: 'move', to: [10, 20] },
        { type: 'step', kind: 'curve', control: [80, -90], to: [150, 70] },
      ],
      marks: input.marks?.map(mark => ({ ...mark, position: 0.7 })),
    };
    const expected = compilePath(f.resolve(nextInput), f.context);
    const restored = createWorkspaceCompileState(f.shared);
    f.workspace.paintRegistry.getResources().forEach(resource => restored.paintRegistry.importResource(resource));
    emitArrow.mockClear();
    emitMark.mockClear();
    const next = compilePath(
      f.resolve(nextInput),
      {
        ...f.context,
        registerPaint: restored.paintRegistry.register,
      },
      {
        layout: {
          marks: first.layout.marks?.map(({ visual }) => ({ visual })),
          labels: { host: [{ measurement: first.layout.labels?.host?.[0]?.measurement }] },
        },
        emit: {
          arrows: first.emit.arrows,
          marks: first.emit.marks?.map(mark => ({ content: mark.content })),
          labels: { host: [{ content: first.emit.labels?.host?.[0]?.content }] },
        },
      },
    );
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(emitArrow).not.toHaveBeenCalled();
    expect(emitMark).not.toHaveBeenCalled();
    expect(next.emit.arrows?.end?.content).toBe(first.emit.arrows?.end?.content);
    expect(next.emit.marks?.[0]?.content).toBe(first.emit.marks?.[0]?.content);
    expect(next.layout.marks?.[0]?.placement).not.toEqual(first.layout.marks?.[0]?.placement);
    expect(JSON.stringify(first)).toBe(before);
  });

  it('复用已放置标签和主体时，宿主身份与变换包装不改写缓存', () => {
    const f = fixture();
    const input: IRPath = {
      type: 'path',
      label: { text: 'label', interrupt: true },
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [160, 0] },
      ],
    };
    const first = compilePath(f.resolve(input), f.context);
    const before = JSON.stringify(first);
    const resolution = f.resolve({ ...input, id: 'new-id', meta: { owner: 'new' }, rotate: 30 });
    const expected = compilePath(resolution, f.context);
    const registerPaint = vi.fn((paint: Parameters<PathCompileContext['registerPaint']>[0]) =>
      f.context.registerPaint(paint),
    );
    const next = compilePath(
      resolution,
      { ...f.context, registerPaint },
      {
        layout: { ...first.layout, overall: undefined },
        emit: { body: first.emit.body, labels: first.emit.labels },
      },
    );
    expect(registerPaint).not.toHaveBeenCalled();
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(next.emit.body).toBe(first.emit.body);
    expect(next.emit.labels?.host?.[0]?.overall).toBe(first.emit.labels?.host?.[0]?.overall);
    expect(JSON.stringify(first)).toBe(before);
  });
});

describe('路径整体与局部布局命中', () => {
  it('路径整体输出不能代替布局，空值同样需要配套事实', () => {
    const f = fixture();
    const resolution = f.resolve({ ...f.input, label: { text: 'label' } });
    const first = compilePath(resolution, f.context);
    const measureText = vi.fn(f.context.measureText);
    const registerPaint = vi.fn((paint: Parameters<PathCompileContext['registerPaint']>[0]) =>
      f.context.registerPaint(paint),
    );
    expect(() =>
      compilePath(
        resolution,
        { ...f.context, measureText, registerPaint },
        { targetMap: first.targetMap, emit: { overall: first.emit.overall } },
      ),
    ).toThrow(/layout/);
    expect(() => compilePath(resolution, f.context, { emit: { overall: null } })).toThrow(/layout/);
    expect(() =>
      compilePath(resolution, f.context, {
        targetMap: first.targetMap,
        layout: first.layout,
        emit: { overall: null },
      }),
    ).toThrow('Prepared Path emit requires a matching layout.');
    expect(() =>
      compilePath(resolution, f.context, {
        targetMap: first.targetMap,
        layout: { overall: null },
        emit: first.emit,
      }),
    ).toThrow('Prepared Path emit requires a matching layout.');
    expect(registerPaint).not.toHaveBeenCalled();
    expect(measureText).not.toHaveBeenCalled();
  });

  it('逐标签和标记放置与 body 命中时，无需反推逻辑度量', () => {
    const f = fixture();
    const input: IRPath = {
      ...f.input,
      label: { text: 'gap', interrupt: true },
      marks: [{ position: 0.3, shape: 'plus' }],
    };
    const first = compilePath(f.resolve(input), f.context);
    const resolution = f.resolve({ ...input, style: { stroke: 'red' } });
    const expected = compilePath(resolution, f.context);
    const measureText = vi.fn(f.context.measureText);
    const next = compilePath(
      resolution,
      { ...f.context, measureText },
      {
        targetMap: first.targetMap,
        layout: {
          geometry: first.layout.geometry,
          labels: first.layout.labels,
          marks: first.layout.marks,
          body: first.layout.body,
        },
      },
    );
    expect(next.emit.overall).toEqual(expected.emit.overall);
    expect(next.layout.metrics).toBeUndefined();
    expect(next.layout.labels?.host?.[0]?.placement).toBe(first.layout.labels?.host?.[0]?.placement);
    expect(next.layout.marks?.[0]?.placement).toBe(first.layout.marks?.[0]?.placement);
    expect(next.layout.body).toBe(first.layout.body);
    expect(measureText).not.toHaveBeenCalled();
  });
});

describe('沿线标记的局部资源身份', () => {
  const gradient = (angle: number) => ({
    kind: 'linearGradient' as const,
    angle,
    stops: [
      { offset: 0, color: '#ffffff' },
      { offset: 1, color: '#112233' },
    ],
  });
  const create = () => {
    const emit = vi.fn<Parameters<typeof defineMark>[0]['emit']>(({ stroke, fill }) => {
      if (
        typeof stroke !== 'object' ||
        stroke.kind !== 'resourceRef' ||
        typeof fill !== 'object' ||
        fill.kind !== 'resourceRef'
      )
        throw Error('expected local references');
      return [
        {
          type: 'group',
          children: [
            {
              type: 'rect',
              x: 0,
              y: 0,
              width: stroke.id === 'alias' ? 31 : 7,
              height: 5,
              stroke: { ...fill },
              fill: { ...stroke },
              meta: { kind: 'resourceRef', id: stroke.id },
            },
          ],
        },
      ];
    });
    const f = fixture({ marks: [defineMark({ name: 'local-id', emit })] });
    const input: IRPath = {
      type: 'path',
      style: { stroke: 'blue', strokeWidth: 2 },
      marks: [{ position: 0.5, shape: 'local-id', stroke: gradient(-0) as never, fill: gradient(0) as never }],
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
    };
    return { ...f, emit, canon: f.resolve(input) };
  };
  it('宿主别名不影响几何，复制的引用可交换，元数据不重写', () => {
    const { canon, context, emit } = create();
    const direct = compilePath(canon, context);
    const alias = compilePath(canon, {
      ...context,
      registerPaint: p => (typeof p === 'object' ? { kind: 'resourceRef', id: 'alias' } : p),
    });
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit.mock.calls[0][0].stroke).toEqual(emit.mock.calls[1][0].stroke);
    expect(alias.emit.overall?.boundsPoints).toEqual(direct.emit.overall?.boundsPoints);
    expect(alias.emit.marks?.[0]?.content).toMatchObject([
      { children: [{ width: 7, stroke: { id: 'alias' }, fill: { id: 'alias' }, meta: emit.mock.calls[0][0].stroke }] },
    ]);
  });
  it('同一局部 ID 对应不同正式值时拒绝，换回一致绑定可以重试', () => {
    const { canon, context } = create();
    expect(() =>
      compilePath(canon, {
        ...context,
        registerPaint: p =>
          typeof p === 'object' && p.spec.kind === 'linearGradient'
            ? Object.is(p.spec.angle, -0)
              ? '#f00'
              : '#00f'
            : undefined,
      }),
    ).toThrow(/conflicting.*paint/i);
    const actual = compilePath(canon, {
      ...context,
      registerPaint: p =>
        typeof p === 'object' && p.spec.kind === 'linearGradient' && Object.is(p.spec.angle, -0)
          ? { kind: 'contextStroke' }
          : undefined,
    });
    expect(actual.emit.marks?.[0]?.content).toMatchObject([
      { children: [{ stroke: { kind: 'contextStroke' }, fill: { kind: 'contextStroke' } }] },
    ]);
  });

  it('标准宿主的多个沿线标记只发射一次相同图案', () => {
    const tile = vi.fn((): Array<ScenePrimitive> => []);
    const f = fixture({
      patterns: [definePattern({ name: 'counted-tile', emit: tile })],
      marks: [
        defineMark({
          name: 'with-pattern',
          emit: ({ fill }) => [{ type: 'rect', x: 0, y: 0, width: 5, height: 5, fill }],
        }),
      ],
    });
    const canon = f.resolve({
      ...f.input,
      marks: [0.2, 0.7].map(position => ({
        position,
        shape: 'with-pattern',
        fill: { kind: 'pattern' as const, shape: 'counted-tile' },
      })),
    });
    const output = compilePath(canon, { ...f.context, registerPaint: f.workspace.paintRegistry.register });
    expect(output.emit.marks).toHaveLength(2);
    expect(f.workspace.paintRegistry.getResources()).toHaveLength(1);
    expect(tile).toHaveBeenCalledTimes(1);
  });
  it('宿主重复使用返回容器不能掩盖别名冲突或改写已输出的值', () => {
    const { canon, context } = create();
    const pooled = { kind: 'resourceRef' as const, id: 'first' };
    let index = 0;
    expect(() =>
      compilePath(canon, {
        ...context,
        registerPaint: p => {
          if (typeof p !== 'object') return p;
          pooled.id = String(++index);
          return pooled;
        },
      }),
    ).toThrow(/conflicting.*paint/i);
    pooled.id = 'alias';
    const actual = compilePath(canon, { ...context, registerPaint: p => (typeof p === 'object' ? pooled : p) });
    pooled.id = 'changed';
    expect(actual.emit.marks?.[0]?.content).toMatchObject([
      { children: [{ stroke: { id: 'alias' }, fill: { id: 'alias' } }] },
    ]);
  });
});

it('显式 viewBox 下仍拒绝右侧标签偏移溢出的路径，并报告 IR 路径', () => {
  const scene: IRScene = {
    type: 'scene',
    version: 1,
    viewBox: { x: 0, y: 0, width: 100, height: 100 },
    children: [
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [1e308, 0] },
          { type: 'step', kind: 'line', to: [1e308, 100] },
        ],
        label: { text: 'overflow', side: 'right', distance: 1e308 },
      },
    ],
  };
  const compile = () => compileScene(scene, createCompileRuntime(scene, { precision: 0 }));
  expect(compile).toThrow(RetikzCoreError);
  expect(compile).toThrow(
    expect.objectContaining({
      code: RetikzCoreErrorCode.Compile,
      message: expect.stringMatching(/children\[0\].*non-finite bounds point at index \d+/),
    }),
  );
});

it('只求路径布局不登记绘制资源，完整布局可独立复用于绘制', () => {
  const f = fixture();
  const canon = f.resolve({ ...f.input, rotate: 30, label: { text: 'line' } });
  const measureText = vi.fn(f.context.measureText);
  const context = { ...f.context, measureText };
  const { layout, targetMap } = layoutPath(canon, context);
  const { overall } = layout;
  expect(overall?.boundsPoints.length).toBeGreaterThan(1);
  expect(measureText).toHaveBeenCalled();
  expect(f.registerPaint).not.toHaveBeenCalled();
  measureText.mockClear();
  f.pointOfTarget.mockClear();
  if (overall === null) throw new Error('Expected a nonempty path layout.');
  expect(Object.isFrozen(overall)).toBe(true);
  expect(Object.isFrozen(overall.boundsPoints)).toBe(true);
  expect(overall.boundsPoints.every(point => Object.isFrozen(point))).toBe(true);
  expect(Object.getOwnPropertySymbols(overall)).toHaveLength(0);
  expect(() => compilePath(canon, context, { layout: { overall: { ...overall } }, targetMap })).toThrow(/authentic/);
  const descriptors = Object.getOwnPropertyDescriptors(overall);
  const forged = Object.defineProperties(
    {},
    {
      ...descriptors,
      boundsPoints: { ...descriptors.boundsPoints, value: [[0, 0]] },
    },
  ) as typeof overall;
  expect(() => compilePath(canon, context, { layout: { overall: forged }, targetMap })).toThrow(/authentic/);
  const preparedLayout = { overall };
  const final = compilePath(canon, context, { layout: preparedLayout, targetMap });
  expect(final.layout).toBe(preparedLayout);
  expect(final.emit.overall?.boundsPoints).toEqual(overall.boundsPoints);
  expect(measureText).not.toHaveBeenCalled();
  expect(f.pointOfTarget).not.toHaveBeenCalled();
  expect(final.emit.overall).toEqual(compilePath(canon, f.context).emit.overall);
});
