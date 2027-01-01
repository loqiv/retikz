import type { IRPath, IRScene } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { readWeaveCurrent, WeaveManager } from '../../src/weave';
import { compileTestResult } from '../helpers/compilation';

describe('Path 三层复用', () => {
  it.each([
    { hidden: { stroke: 'none' }, markOpacity: undefined },
    { hidden: { opacity: 0 }, markOpacity: undefined },
    { hidden: { opacity: 1e-200 }, markOpacity: 1e-200 },
  ] as const)('宿主外观 %j 隐藏末端标记再恢复时，旋转中心与场景范围始终匹配全量编译', ({ hidden, markOpacity }) => {
    const style = { stroke: 'blue', strokeWidth: 3, opacity: 1 } as const;
    const path: IRPath = {
      type: 'path',
      id: 'marked',
      rotate: 30,
      style,
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
      label: { text: 'x', side: 'center' },
      marks: [{ shape: 'plus', position: 1, opacity: markOpacity }],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    session.mount();
    const entry = readWeaveCurrent(session.root).children[0];
    if (entry.type !== 'path') throw new Error('Expected path');
    for (const nextStyle of [{ ...style, ...hidden }, style]) {
      const before = readWeaveCurrent(entry).compile!.value;
      const next: IRPath = { ...path, style: nextStyle };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', id: 'marked', scopeId: session.root.scopeId }, input: next }],
      });
      const expected = compileTestResult({ ...source, children: [next] });
      expect(update.compilation.result).toEqual(expected);
      update.commit();
      update.finish();
      const current = readWeaveCurrent(entry).compile!.value;
      const priorGroup = before.emit.overall?.primitives[0];
      const group = current.emit.overall?.primitives[0];
      if (priorGroup?.type !== 'group' || group?.type !== 'group') throw new Error('Expected rotated paths');
      expect(group.transforms).not.toEqual(priorGroup.transforms);
      expect(current.layout.overall?.boundsPoints).not.toEqual(before.layout.overall?.boundsPoints);
      expect(current.targetMap).toBe(before.targetMap);
      for (const key of ['geometry', 'metrics', 'positions', 'body'] as const)
        expect(current.layout[key]).toBe(before.layout[key]);
      expect(current.layout.labels!.host![0].placement).toBe(before.layout.labels!.host![0].placement);
      expect(current.layout.labels!.host![0].measurement).toBe(before.layout.labels!.host![0].measurement);
      expect(current.layout.marks![0].placement).toBe(before.layout.marks![0].placement);
      expect(current.layout.marks![0].visual).toBe(before.layout.marks![0].visual);
    }
  });

  it('换色保留描边主体布局，换宽度依赖新布局', () => {
    const path: IRPath = {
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
      const old = readWeaveCurrent(entry).compile!.value;
      const next: IRPath = { ...path, style: { stroke: 'blue', strokeWidth: width } };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', id: 'line', scopeId: session.root.scopeId }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      update.commit();
      update.finish();
      const current = readWeaveCurrent(entry).compile!.value;
      expect(current.emit.body).not.toBe(old.emit.body);
      expect(current.layout.body === old.layout.body).toBe(width === 1);
    }
  });
  it('圆角候选回滚不污染原始度量，后续半径更新保留原始模型', () => {
    const path: IRPath = {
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
      const next: IRPath = { ...path, cornerRadius };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'corner' }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      if (commit) {
        update.commit();
        update.finish();
        const positions = readWeaveCurrent(node).compile?.value.layout.positions;
        expect(positions).not.toBe(previous?.layout.positions);
        expect(positions?.original).toBe(previous?.layout.positions?.original);
      } else {
        update.rollback();
        expect(readWeaveCurrent(node).compile?.value).toBe(previous);
      }
      expect(mounted.compilation.result).toEqual(snapshot);
    }
  });

  it('路径缩短至无法绘制时不恢复旧绘制资源', () => {
    const path: IRPath = {
      type: 'path',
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
    const session = new WeaveManager(source);
    session.mount();
    const next = { ...path, children: [] };
    const update = session.prepareUpdate({
      patched: [
        { kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'conditional' }, input: next },
      ],
    });
    expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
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
    const path: IRPath = {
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
    expect(readWeaveCurrent(sessionPath).compile!.value.layout.marks![1].visual!.resources).toHaveLength(1);
    expect(extra.compilation.result).toEqual(compileTestResult({ ...source, children: [{ ...path, marks: both }] }));
    expect(readWeaveCurrent(freshPath).compile!.value.layout.marks![1].visual!.resources).toHaveLength(1);
    for (const marks of [
      [{ shape: 'star', position: 0.3, fill: gradient('#ff0000') }],
      [{ shape: 'star', position: 0.6, fill: gradient('#0000ff') }],
      [],
    ]) {
      const next: IRPath = { ...path, marks };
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
    const path: IRPath = {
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
    const next: IRPath = { ...path, marks: [{ shape: 'star', position: 0.8 }] };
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
    const path: IRPath = {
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
      const next: IRPath = { ...path, marks: [{ shape: 'star', position: pos, positionMode, positionGeometry }] };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'moving' }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      update.commit();
      update.finish();
      const compiled = readWeaveCurrent(node).compile?.value;
      expect(compiled?.targetMap).toBe(previous?.targetMap);
      expect(compiled?.layout.geometry).toBe(previous?.layout.geometry);
      expect(compiled?.layout.positions).toBe(previous?.layout.positions);
      expect(compiled?.emit.marks?.[0]?.content).toBe(previous?.emit.marks?.[0]?.content);
    }
  });

  it('标签沿路径移动保留测量，正文变化只失效标签测量而保留几何', () => {
    const path: IRPath = {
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
    const measurement = previous?.layout.labels?.host?.[0]?.measurement;
    expect(measurement).toBeDefined();
    expect(previous?.layout.geometry).toBeDefined();
    for (const text of ['label', 'renamed']) {
      const next: IRPath = { ...path, label: [{ text, position: 0.8 }] };
      const update = session.prepareUpdate({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId: session.root.scopeId, id: 'line' }, input: next }],
      });
      expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [next] }));
      update.commit();
      update.finish();
      const current = readWeaveCurrent(entry).compile?.value;
      expect(current?.layout.geometry).toBe(previous?.layout.geometry);
      const currentMeasurement = current?.layout.labels?.host?.[0]?.measurement;
      expect(currentMeasurement).toBeDefined();
      if (text === 'label') expect(currentMeasurement).toBe(measurement);
      else expect(currentMeasurement).not.toBe(measurement);
    }
  });
  it('省略与显式默认端帽复用同一最终结果', () => {
    const path: IRPath = {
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
          input: { ...path, style: { lineCap: 'butt' } },
        },
      ],
    });
    expect(update.compilation.result).toEqual(mounted.compilation.result);
    update.commit();
    update.finish();
    expect(readWeaveCurrent(node).compile?.value).toBe(previous);
  });
  it('省略与显式固定样式默认值复用编译结果', () => {
    const path: IRPath = {
      type: 'path',
      id: 'line',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
    };
    const source: IRScene = { type: 'scene', version: 1, children: [path] };
    const session = new WeaveManager(source);
    session.mount();
    const node = readWeaveCurrent(session.root).children[0];
    if (node.type !== 'path') throw new Error('Expected path');
    const previous = readWeaveCurrent(node).compile?.value;
    const explicit: IRPath = {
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
    expect(update.compilation.result).toEqual(compileTestResult({ ...source, children: [explicit] }));
    update.commit();
    update.finish();
    expect(readWeaveCurrent(node).compile?.value).toBe(previous);
  });
});

it('Scope 换色只沿用有效的几何', () => {
  const children: IRPath['children'] = [
    { type: 'step', kind: 'move', to: [0, 0] },
    { type: 'step', kind: 'line', to: [40, 0] },
  ];
  const path: IRPath = { type: 'path', children };
  const scope = (stroke: 'red' | 'blue') => ({ type: 'scope' as const, defaults: { path: { style: { stroke } } } });
  const scene = (stroke: 'red' | 'blue'): IRScene => ({
    type: 'scene',
    version: 1,
    children: [{ ...scope(stroke), children: [path] }],
  });
  const manager = new WeaveManager(scene('red'));
  manager.mount();
  const root = readWeaveCurrent(manager.root).children[0];
  if (root.type !== 'scope') throw Error('scope');
  const entry = readWeaveCurrent(root).children[0];
  if (entry.type !== 'path') throw Error('path');
  const first = readWeaveCurrent(entry).compile!.value;
  const update = manager.prepareUpdate({
    patched: [{ kind: 'update', target: { kind: 'scope', scopeId: root.scopeId }, input: scope('blue') }],
  });
  expect(update.compilation.result).toEqual(compileTestResult(scene('blue')));
  update.commit();
  update.finish();
  const next = readWeaveCurrent(entry).compile!.value;
  expect(next.targetMap).toBe(first.targetMap);
  expect(next.layout.overall).toBe(first.layout.overall);
});
