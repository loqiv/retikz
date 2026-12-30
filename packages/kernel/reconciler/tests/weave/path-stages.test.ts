import type { IRPathBase, IRScene } from '@retikz/core';
import { definePath, PathBaseSchema } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { readWeaveCurrent, WeaveManager } from '../../src/weave';
import { compileTestResult } from '../helpers/compilation';

describe('Path 三层复用', () => {
  it('换色保留描边主体布局，换宽度依赖新布局', () => {
    const path: IRPathBase = {
      type: 'path',
      id: 'line',
      style: { stroke: 'red', strokeWidth: 1 },
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [40, 0] },
      ],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    session.mount();
    const entry = readWeaveCurrent(session.root).children[0];
    if (entry.type !== 'path') throw new Error('Expected path');
    for (const width of [1, 3]) {
      const old = readWeaveCurrent(entry).compile!.value.stroke!;
      const next: IRPathBase = { ...path, style: { stroke: 'blue', strokeWidth: width } };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', id: 'line', scopeId: session.root.scopeId }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      update.commit();
      update.finish();
      const current = readWeaveCurrent(entry).compile!.value.stroke!;
      expect(current.emit?.body).not.toBe(old.emit?.body);
      expect(current.layout?.body === old.layout?.body).toBe(width === 1);
    }
  });
  it('圆角候选回滚不污染原始度量，后续半径更新保留原始模型', () => {
    const path: IRPathBase = {
      type: 'path',
      id: 'corner',
      cornerRadius: 10,
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [80, 0] },
        { type: 'step', kind: 'line', to: [80, 40] },
      ],
      marks: [{ shape: 'star', position: 0.7 }],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    const mounted = session.mount();
    const node = readWeaveCurrent(session.root).children[0];
    if (node.type !== 'path') throw new Error('Expected path');
    const previous = readWeaveCurrent(node).compile?.value;
    const snapshot = structuredClone(mounted.compilation.result);
    for (const [cornerRadius, commit] of [
      [18, false],
      [5, true],
    ] as const) {
      const next: IRPathBase = { ...path, cornerRadius };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'corner' }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      if (commit) {
        update.commit();
        update.finish();
        const positions = readWeaveCurrent(node).compile?.value.stroke?.layout?.positions;
        expect(positions).not.toBe(previous?.stroke?.layout?.positions);
        expect(positions?.original).toBe(previous?.stroke?.layout?.positions?.original);
      } else {
        update.rollback();
        expect(readWeaveCurrent(node).compile?.value).toBe(previous);
      }
      expect(mounted.compilation.result).toEqual(snapshot);
    }
  });

  it('自定义路径停止调用 emitStroke 时不恢复旧绘制资源', () => {
    const definition = definePath({
      name: 'conditional',
      schema: PathBaseSchema.extend({ kind: literal('conditional') }),
      layout: context => {
        if (context.path.cornerRadius === 0) return null;
        const part = context.layoutStroke();
        return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
      },
      emit: (context, part) => context.emitPart(part),
    });
    const path: IRPathBase = {
      type: 'path',
      kind: 'conditional',
      id: 'conditional',
      cornerRadius: 10,
      style: {
        stroke: {
          kind: 'linearGradient',
          stops: [
            { offset: 0, color: '#ff0000' },
            { offset: 1, color: '#0000ff' },
          ],
        },
      },
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [80, 0] },
      ],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const options = { paths: [definition] };
    const session = new WeaveManager(source, options);
    session.mount();
    const next = { ...path, cornerRadius: 0 };
    const update = session.prepareUpdate({
      patched: [
        { kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'conditional' }, input: next },
      ],
    });
    expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }, options));
    expect([
      ...update.compilation.result.scene.resources.paints,
      ...update.compilation.result.scene.resources.clips,
    ]).toHaveLength(0);
    update.rollback();
  });

  it('复用位置后替换和删除唯一渐变消费者，不保留旧资源', () => {
    const gradient = (color: `#${string}`) => ({
      kind: 'linearGradient' as const,
      stops: [
        { offset: 0, color },
        { offset: 1, color: '#ffffff' as const },
      ],
    });
    const path: IRPathBase = {
      type: 'path',
      id: 'painted',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
      marks: [{ shape: 'star', position: 0, fill: gradient('#ff0000') }],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    const mounted = session.mount();
    const snapshot = structuredClone(mounted.compilation.result);
    const both = [...path.marks!, { shape: 'star', position: 0.9, fill: gradient('#aaaaaa') }];
    const fresh = new WeaveManager({ ...source, children: [{ ...path, marks: both }] });
    fresh.mount();
    const extra = session.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.root.scopeId, id: 'painted' },
          input: { ...path, marks: both },
        },
      ],
    });
    extra.commit();
    extra.finish();
    const sessionPath = readWeaveCurrent(session.root).children[0];
    const freshPath = readWeaveCurrent(fresh.root).children[0];
    if (sessionPath.type !== 'path' || freshPath.type !== 'path') throw new Error('Expected path');
    expect(readWeaveCurrent(sessionPath).compile!.value.stroke!.layout!.marks![1].visual!.resources).toHaveLength(1);
    expect(extra.compilation.result).toEqual(compileTestResult({ ...source, children: [{ ...path, marks: both }] }));
    expect(readWeaveCurrent(freshPath).compile!.value.stroke!.layout!.marks![1].visual!.resources).toHaveLength(1);
    for (const marks of [
      [{ shape: 'star', position: 0.3, fill: gradient('#ff0000') }],
      [{ shape: 'star', position: 0.6, fill: gradient('#0000ff') }],
      [],
    ]) {
      const next: IRPathBase = { ...path, marks };
      const update = session.prepareUpdate({
        patched: [
          { kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'painted' }, input: next },
        ],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      expect([
        ...update.compilation.result.scene.resources.paints,
        ...update.compilation.result.scene.resources.clips,
      ]).toHaveLength(marks.length === 0 ? 0 : 1);
      update.commit();
      update.finish();
    }
    expect(mounted.compilation.result).toEqual(snapshot);
  });

  it('复用目标后仍跟踪引用，后续坐标更新重新定位', () => {
    const path: IRPathBase = {
      type: 'path',
      id: 'linked',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: { id: 'endpoint' } },
      ],
      marks: [{ shape: 'star', position: 0.2 }],
    };
    const source: IRScene = {
      type: 'scene',
      version: 1,
      children: [{ type: 'coordinate', id: 'endpoint', position: [100, 0] }, path],
    };
    const session = new WeaveManager(source);
    session.mount();
    const next: IRPathBase = { ...path, marks: [{ shape: 'star', position: 0.8 }] };
    const placement = session.prepareUpdate({
      patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'linked' }, input: next }],
    });
    placement.commit();
    placement.finish();
    const coordinate = { type: 'coordinate', id: 'endpoint', position: [200, 50] } as const;
    const update = session.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.root.scopeId, id: 'endpoint' },
          input: { ...coordinate, position: [200, 50] },
        },
      ],
    });
    expect(update.compilation.result).toEqual(
      compileTestResult({ ...source, children: [{ ...coordinate, position: [200, 50] }, next] }),
    );
    update.commit();
    update.finish();
  });

  it('连续更新 mark 位置和模式复用几何与局部内容，同时与全量输出一致', () => {
    const path: IRPathBase = {
      type: 'path',
      id: 'moving',
      cornerRadius: 10,
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [80, 0] },
        { type: 'step', kind: 'line', to: [80, 40] },
      ],
      marks: [{ shape: 'star', position: 0 }],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    session.mount();
    const node = readWeaveCurrent(session.root).children[0];
    if (node.type !== 'path') throw new Error('Expected path');
    const previous = readWeaveCurrent(node).compile?.value;
    expect(previous?.targetMap).toBeDefined();
    for (const [pos, positionMode, positionGeometry] of [
      [0.25, 'step', 'original'],
      [0.5, 'step', 'rounded'],
      [0.75, 'length', 'original'],
      [1, 'length', 'rounded'],
      [0.1, 'length', 'rounded'],
      [0.6, 'step', 'original'],
    ] as const) {
      const next: IRPathBase = { ...path, marks: [{ shape: 'star', position: pos, positionMode, positionGeometry }] };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'moving' }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      update.commit();
      update.finish();
      const compiled = readWeaveCurrent(node).compile?.value;
      expect(compiled?.targetMap).toBe(previous?.targetMap);
      expect(compiled?.stroke?.layout?.geometry).toBe(previous?.stroke?.layout?.geometry);
      expect(compiled?.stroke?.layout?.positions).toBe(previous?.stroke?.layout?.positions);
      expect(compiled?.stroke?.emit?.marks?.[0]?.content).toBe(previous?.stroke?.emit?.marks?.[0]?.content);
    }
  });

  it('标签沿路径移动保留测量，正文变化只失效标签测量而保留几何', () => {
    const path: IRPathBase = {
      type: 'path',
      id: 'line',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
      label: [{ text: 'label', position: 0.2 }],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    session.mount();
    const entry = readWeaveCurrent(session.root).children[0];
    if (entry.type !== 'path') throw new Error('Expected path');
    const previous = readWeaveCurrent(entry).compile?.value;
    const measurement = previous?.stroke?.layout?.labels?.host?.[0]?.measurement;
    expect(measurement).toBeDefined();
    expect(previous?.stroke?.layout?.geometry).toBeDefined();
    for (const text of ['label', 'renamed']) {
      const next: IRPathBase = { ...path, label: [{ text, position: 0.8 }] };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'line' }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      update.commit();
      update.finish();
      const current = readWeaveCurrent(entry).compile?.value;
      expect(current?.stroke?.layout?.geometry).toBe(previous?.stroke?.layout?.geometry);
      const currentMeasurement = current?.stroke?.layout?.labels?.host?.[0]?.measurement;
      expect(currentMeasurement).toBeDefined();
      if (text === 'label') expect(currentMeasurement).toBe(measurement);
      else expect(currentMeasurement).not.toBe(measurement);
    }
  });
  it('省略与显式 stroke 种类复用同一最终结果', () => {
    const path: IRPathBase = {
      type: 'path',
      id: 'line',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [10, 0] },
      ],
    };
    const session = new WeaveManager({ type: 'scene', version: 1, children: [path] });
    const mounted = session.mount();
    const node = readWeaveCurrent(session.root).children[0];
    if (node.type !== 'path') throw new Error('Expected path');
    const previous = readWeaveCurrent(node).compile?.value;
    const update = session.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.root.scopeId, id: 'line' },
          input: { ...path, kind: 'stroke' },
        },
      ],
    });
    expect(update.compilation.result).toEqual(mounted.compilation.result);
    update.commit();
    update.finish();
    expect(readWeaveCurrent(node).compile?.value).toBe(previous);
  });
  it('省略与显式固定样式默认值复用自定义编译结果', () => {
    let calls = 0;
    const definition = definePath({
      name: 'tracked',
      schema: PathBaseSchema.extend({ kind: literal('tracked') }),
      layout: context => {
        calls++;
        const part = context.layoutStroke();
        return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
      },
      emit: (context, part) => context.emitPart(part),
    });
    const path: IRPathBase = {
      type: 'path',
      kind: 'tracked',
      id: 'line',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source, { paths: [definition] });
    session.mount();
    const before = calls;
    const node = readWeaveCurrent(session.root).children[0];
    if (node.type !== 'path') throw new Error('Expected path');
    const previous = readWeaveCurrent(node).compile?.value;
    const explicit: IRPathBase = {
      ...path,
      style: {
        fillRule: 'nonzero',
        dashOffset: 0,
        lineCap: 'butt',
        lineJoin: 'miter',
        opacity: { overall: 1, fill: 1, stroke: 1 },
        blendMode: 'normal',
      },
    };
    const update = session.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.root.scopeId, id: 'line' },
          input: explicit,
        },
      ],
    });
    expect(calls).toBe(before);
    expect(update.compilation.result).toEqual(
      compileTestResult({ ...source, children: [explicit] }, { paths: [definition] }),
    );
    update.commit();
    update.finish();
    expect(readWeaveCurrent(node).compile?.value).toBe(previous);
  });
});

it('不使用内置描边的扩展也能独立复用目标与布局；描边启用状态是几何依赖', () => {
  let calls = 0;
  const definition = definePath({
    name: 'layout-counter',
    schema: PathBaseSchema.extend({ kind: literal('layout-counter') }),
    layout: ({ strokeGeometry: { isStrokeEnabled, strokeWidth } }) => {
      calls++;
      return {
        boundsPoints: [
          [0, 0],
          [10 + (isStrokeEnabled ? strokeWidth : 0), 10],
        ],
        outputInput: undefined,
      };
    },
    emit: ({ appearance }) => [
      { type: 'rect', width: 10, height: 10, x: 0, y: 0, fill: appearance.fill, opacity: appearance.opacity },
    ],
  });
  const path: IRPathBase = { type: 'path', kind: definition.name, id: 'custom', style: { fill: 'red' } };
  const scene: IRScene = { type: 'scene', version: 1, children: [path] };
  const session = new WeaveManager(scene, { paths: [definition] });
  session.mount();
  const initial = calls;
  const update = (style: IRPathBase['style']) => {
    const next = session.prepareUpdate({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.root.scopeId, id: 'custom' },
          input: { ...path, style },
        },
      ],
    });
    next.commit();
    next.finish();
    return next.compilation.result.scene.primitives[0];
  };
  expect(update({ fill: 'blue', opacity: 0.4 })).toMatchObject({ fill: 'blue', opacity: 0.4 });
  expect(calls).toBe(initial);
  update({ fill: 'blue', stroke: 'red' });
  expect(calls).toBe(initial + 1);
  update({ fill: 'blue', stroke: 'green', color: 'red' });
  expect(calls).toBe(initial + 1);
});

it.each([false, true])('Scope 换色只沿用有效的几何，派生描边 %s', derived => {
  const children: IRPathBase['children'] = [
    { type: 'step', kind: 'move', to: [0, 0] },
    { type: 'step', kind: 'line', to: [40, 0] },
  ];
  const definition = definePath({
    name: 'derived',
    schema: PathBaseSchema.extend({ kind: literal('derived') }),
    layout: ctx => {
      const part = ctx.layoutStroke({ type: 'path', children });
      return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
    },
    emit: (ctx, part) => ctx.emitPart(part),
  });
  const path: IRPathBase = derived
    ? { type: 'path', kind: 'derived', style: { stroke: 'black' }, children }
    : { type: 'path', children };
  const scope = (stroke: 'red' | 'blue') => ({ type: 'scope' as const, defaults: { path: { style: { stroke } } } });
  const scene = (stroke: 'red' | 'blue'): IRScene => ({
    type: 'scene',
    version: 1,
    children: [{ ...scope(stroke), children: [path] }],
  });
  const options = { paths: [definition] };
  const manager = new WeaveManager(scene('red'), options);
  manager.mount();
  const root = readWeaveCurrent(manager.root).children[0];
  if (root.type !== 'scope') throw Error('scope');
  const entry = readWeaveCurrent(root).children[0];
  if (entry.type !== 'path') throw Error('path');
  const first = readWeaveCurrent(entry).compile!.value;
  const update = manager.prepareUpdate({
    patched: [{ kind: 'update', target: { kind: 'scope', scopeId: root.scopeId }, input: scope('blue') }],
  });
  expect(update.compilation.result).toEqual(compileTestResult(scene('blue'), options));
  update.commit();
  update.finish();
  const next = readWeaveCurrent(entry).compile!.value;
  expect(next.targetMap).toBe(first.targetMap);
  if (!derived) expect(next.layout).toBe(first.layout);
});
