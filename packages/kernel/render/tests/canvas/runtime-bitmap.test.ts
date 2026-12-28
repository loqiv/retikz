// @vitest-environment jsdom
import type { CssColorValue, ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { ReconcilerCommitTarget, SceneCommit } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SceneRuntimeSnapshot } from '../../src';
import { createCanvasRenderer } from '../../src/canvas/runtime';
import {
  animatedScene,
  createCorePair,
  createSession,
  scene,
  snapshotMessage,
  updatePrimitive,
} from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});
import type { Canvas as NapiCanvas } from '@napi-rs/canvas';

import { renderToCanvas } from '../../src/canvas/dom';

describe('内置 Canvas 渲染器：离屏位图、局部重绘与像素一致', () => {
  it('Canvas commit 通过 offscreen bitmap 一次交换并推进 snapshot', () => {
    const drawImage = vi.fn();
    const contexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const existing = contexts.get(this);
      if (existing !== undefined) return existing;

      const functions = new Map<PropertyKey, ReturnType<typeof vi.fn>>();
      const context = new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          const callback = functions.get(key) ?? vi.fn();
          functions.set(key, callback);

          return callback;
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
      contexts.set(this, context);

      return context;
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host);

    expect(drawImage).toHaveBeenCalledTimes(1);

    session.replace(scene('#22c55e'));

    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(handle.read().snapshot.revision).toBe(1);

    session.dispose();
  });

  it('Canvas handler-only config transaction 复用 committed bitmap', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host);
    const previousRead = handle.read();

    expect(drawImage).toHaveBeenCalledTimes(1);

    session.updateConfig({
      handlerContributions: [{ registration: 0, handlers: {} }],
    });

    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(handle.read()).not.toBe(previousRead);
    expect(handle.read().snapshot.revision).toBe(1);

    session.dispose();
  });

  it('Canvas offscreen full render 继承 host currentColor 与 defaultFontFamily', () => {
    let computedStyle = {
      color: 'rgb(1, 2, 3)',
      fontFamily: 'Retikz Test',
    } as CSSStyleDeclaration;
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(() => computedStyle);
    const strokeStyles: Array<unknown> = [];
    const fonts: Array<unknown> = [];
    const frames: Array<FrameRequestCallback> = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'strokeStyle') strokeStyles.push(value);
          if (key === 'font') fonts.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host, { ir: animatedScene('currentColor', 'manual') });

    expect(strokeStyles).toContain('rgb(1, 2, 3)');
    expect(fonts.some(font => String(font).includes('Retikz Test'))).toBe(true);

    strokeStyles.length = 0;
    fonts.length = 0;
    handle.read().animation?.play();
    frames.at(-1)?.(0);

    expect(strokeStyles).toContain('rgb(1, 2, 3)');
    expect(fonts.some(font => String(font).includes('Retikz Test'))).toBe(true);

    computedStyle = { color: 'rgb(4, 5, 6)', fontFamily: 'Retikz Changed' } as CSSStyleDeclaration;
    session.updateConfig({});

    expect(strokeStyles).toContain('rgb(4, 5, 6)');
    expect(fonts.some(font => String(font).includes('Retikz Changed'))).toBe(true);

    session.dispose();
  });

  it('Canvas display list 按 primitivePath 建索引，不依赖 topology 数组顺序', () => {
    const pair = createCorePair(scene('#ef4444'), scene('#22c55e'));

    expect(
      pair.patch.kind === 'patch' &&
        pair.patch.root === undefined &&
        pair.patch.patches.every(patch => patch.kind === 'update'),
    ).toBe(true);

    const reverseTopology = (snapshot: SceneRuntimeSnapshot): SceneRuntimeSnapshot =>
      Object.freeze({ ...snapshot, topology: Object.freeze([...snapshot.topology].reverse()) });
    const fillStyles: Array<unknown> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'fillStyle') fillStyles.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(reverseTopology(pair.current)), {});
    mount.commit();
    mount.dispose();
    fillStyles.length = 0;
    const prepared = executor.prepare(pair.patch, {});
    prepared.commit();
    prepared.dispose();

    expect(fillStyles).toContain('#22c55e');
    expect(fillStyles).not.toContain('#3b82f6');

    executor.dispose();
  });

  it('Canvas 局部更新重放覆盖受影响区域的稳定上层图元', () => {
    const overlapScene = (fill: CssColorValue): IRScene => ({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'bottom',
          position: [40, 40],
          text: 'bottom',
          style: { fill },
        },
        {
          type: 'node',
          id: 'top',
          position: [40, 40],
          text: 'top',
          style: { fill: '#3b82f6' },
        },
      ],
    });
    const pair = createCorePair(overlapScene('#ef4444'), overlapScene('#22c55e'));

    expect(
      pair.patch.kind === 'patch' &&
        pair.patch.root === undefined &&
        pair.patch.patches.every(patch => patch.kind === 'update'),
    ).toBe(true);

    const fillStyles: Array<unknown> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'fillStyle') fillStyles.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(pair.current), {});
    mount.commit();
    mount.dispose();
    fillStyles.length = 0;
    const prepared = executor.prepare(pair.patch, {});
    prepared.commit();
    prepared.dispose();

    expect(fillStyles).toContain('#22c55e');
    expect(fillStyles).toContain('#3b82f6');

    executor.dispose();
  });

  it('Canvas entity update 只复制 dirty region，不做全画布 drawImage', () => {
    const simpleScene = (fill: CssColorValue): IRScene => ({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'changed',
          position: [20, 20],
          layout: { width: 10, minimumSize: { height: 10 }, padding: 0 },
          style: { fill },
        },
        {
          type: 'node',
          id: 'stable',
          position: [80, 20],
          layout: { width: 10, minimumSize: { height: 10 }, padding: 0 },
          style: { fill: '#3b82f6' },
        },
      ],
    });
    const pair = createCorePair(simpleScene('#ef4444'), simpleScene('#22c55e'));
    const drawImageCalls: Array<Readonly<{ target: HTMLCanvasElement; arguments: ReadonlyArray<unknown> }>> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') {
            return (...arguments_: Array<unknown>) =>
              drawImageCalls.push(Object.freeze({ target: this, arguments: Object.freeze(arguments_) }));
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(pair.current), {});
    mount.commit();
    mount.dispose();
    drawImageCalls.length = 0;

    const prepared = executor.prepare(pair.patch, {});
    prepared.commit();
    prepared.rollback();
    prepared.dispose();

    expect(drawImageCalls.length).toBeGreaterThan(0);
    expect(drawImageCalls.every(call => call.arguments.length === 9)).toBe(true);

    const copiedRegions = drawImageCalls.map(call => ({
      sourceWidth: call.arguments[3],
      sourceHeight: call.arguments[4],
      destinationX: call.arguments[5],
      destinationY: call.arguments[6],
      destinationWidth: call.arguments[7],
      destinationHeight: call.arguments[8],
    }));

    expect(
      copiedRegions.every(
        region =>
          typeof region.sourceWidth === 'number' &&
          region.sourceWidth > 0 &&
          region.sourceWidth < host.width &&
          typeof region.sourceHeight === 'number' &&
          region.sourceHeight > 0 &&
          region.sourceHeight < host.height &&
          region.destinationWidth === region.sourceWidth &&
          region.destinationHeight === region.sourceHeight,
      ),
    ).toBe(true);

    const hostRegions = drawImageCalls.filter(call => call.target === host).map(call => call.arguments.slice(5, 9));

    expect(hostRegions).toHaveLength(2);
    expect(hostRegions[1]).toEqual(hostRegions[0]);

    executor.dispose();
  });

  it('Canvas 完全离屏的 entity update 只提交逻辑状态，不交换像素', () => {
    const offscreenScene = (fill: CssColorValue): IRScene => ({
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'offscreen',
          position: [1_000, 1_000],
          layout: { width: 10, minimumSize: { height: 10 }, padding: 0 },
          style: { fill },
        },
      ],
    });
    const pair = createCorePair(offscreenScene('#ef4444'), offscreenScene('#22c55e'));
    const layout = Object.freeze({ x: 0, y: 0, width: 100, height: 100 });
    const current = Object.freeze({
      ...pair.current,
      scene: Object.freeze({ ...pair.current.scene, layout }),
    });
    const next = Object.freeze({
      ...pair.next,
      scene: Object.freeze({ ...pair.next.scene, layout }),
    });
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') return drawImage;
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    const mountedFrame = executor.read().snapshot;
    drawImage.mockClear();

    const prepared = executor.prepare(pair.patch, {});
    prepared.commit();

    expect(executor.read().snapshot.scene).toEqual(next.scene);
    expect(drawImage).not.toHaveBeenCalled();

    prepared.rollback();

    expect(executor.read().snapshot).toBe(mountedFrame);
    expect(drawImage).not.toHaveBeenCalled();

    prepared.dispose();
    executor.dispose();
  });

  it('Canvas primitive animation update 回退 full bitmap，不进入 dirty transaction', () => {
    const pair = createCorePair(animatedScene('#ef4444', 'manual'), animatedScene('#22c55e', 'manual'));
    const drawImageArgumentCounts: Array<number> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') {
            return (...arguments_: Array<unknown>) => drawImageArgumentCounts.push(arguments_.length);
          }

          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(pair.current), { animation: { snapshotAt: 100 } });
    mount.commit();
    mount.dispose();
    drawImageArgumentCounts.length = 0;

    const prepared = executor.prepare(pair.patch, { animation: { snapshotAt: 100 } });
    prepared.commit();
    prepared.rollback();
    prepared.dispose();

    expect(drawImageArgumentCounts.length).toBeGreaterThan(0);
    expect(drawImageArgumentCounts.every(count => count === 3)).toBe(true);

    executor.dispose();
  });

  it.each(['重叠图元', '重绘边缘'] as const)('Canvas 局部更新与全量绘制逐像素一致：%s', async scenario => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const backings = new WeakMap<HTMLCanvasElement, NapiCanvas>();

    const backingOf = (element: HTMLCanvasElement): NapiCanvas => {
      const existing = backings.get(element);
      if (existing !== undefined && existing.width === element.width && existing.height === element.height) {
        return existing;
      }

      const backing = createCanvas(element.width, element.height);
      backings.set(element, backing);

      return backing;
    };

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const context = backingOf(this).getContext('2d');
      return new Proxy(context as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') {
            return (source: CanvasImageSource, ...arguments_: Array<unknown>) => {
              const resolved = source instanceof HTMLCanvasElement ? backingOf(source) : source;
              return Reflect.apply(Reflect.get(target, key) as (...values: Array<unknown>) => unknown, target, [
                resolved,
                ...arguments_,
              ]);
            };
          }

          const value = Reflect.get(target, key, target);

          return typeof value === 'function' ? value.bind(target) : value;
        },
        set: (target, key, value) => Reflect.set(target, key, value, target),
      });
    });

    const currentPath: Extract<ScenePrimitive, Readonly<{ type: 'path' }>> = {
      type: 'path',
      id: 'miter',
      commands: [
        { kind: 'move', to: [20, 60] },
        { kind: 'line', to: [40, 10] },
        { kind: 'line', to: [42, 60] },
      ],
      stroke: '#ef4444',
      strokeWidth: 10,
      lineJoin: 'miter',
    };
    const currentText: Extract<ScenePrimitive, Readonly<{ type: 'text' }>> = {
      type: 'text',
      id: 'italic',
      x: 42,
      y: 30,
      lines: [{ text: 'Italic', fontStyle: 'italic' }],
      fill: '#2563eb',
      fontSize: 24,
      fontStyle: 'italic',
      align: 'start',
      baseline: 'top',
      lineHeight: 28,
      measuredWidth: 52,
      measuredHeight: 28,
    };
    const overlay: Extract<ScenePrimitive, Readonly<{ type: 'rect' }>> = {
      type: 'rect',
      id: 'overlay',
      x: 70,
      y: 20,
      width: 30,
      height: 30,
      fill: '#22c55e',
    };
    // 相邻色条不与改色矩形相交，但落在要提交的两像素扩边内
    const neighbor = { ...overlay, id: 'neighbor', x: overlay.x + overlay.width + 1, width: 1 };
    const currentPrimitives: Array<ScenePrimitive> =
      scenario === '重绘边缘' ? [overlay, neighbor] : [currentPath, currentText, overlay];
    const nextPrimitives: Array<ScenePrimitive> =
      scenario === '重绘边缘'
        ? [{ ...overlay, fill: '#f59e0b' }, neighbor]
        : [
            { ...currentPath, stroke: '#f59e0b', commands: [...currentPath.commands] },
            { ...currentText, x: 46, lines: [{ text: 'Italic!', fontStyle: 'italic' }] },
            overlay,
          ];
    const root = createSceneIdentity(['root']);
    const identities = currentPrimitives.map((_, index) => createSceneIdentity(['item', String(index)]));
    const snapshot = (revision: number, primitives: Array<ScenePrimitive>): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 120, height: 80 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives,
      },
      topology: primitives.map((primitive, index) => ({
        identity: identities[index],
        semanticOwner: identities[index],
        parent: root,
        primitivePath: ['primitives', index],
        ...(primitive.id === undefined ? {} : { publicId: primitive.id }),
      })),
    });
    const current = snapshot(0, currentPrimitives);
    const next = snapshot(1, nextPrimitives);
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: nextPrimitives.flatMap((primitive, index) =>
        primitive === currentPrimitives[index]
          ? []
          : [updatePrimitive(identities[index], identities[index], primitive)],
      ),
    };

    const host = document.createElement('canvas');
    host.width = 120;
    host.height = 80;
    document.body.appendChild(host);
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    const prepared = executor.prepare(patch, {});
    prepared.commit();
    prepared.dispose();

    const oracle = document.createElement('canvas');
    oracle.width = 120;
    oracle.height = 80;
    renderToCanvas(oracle, next.scene);
    const actual = backingOf(host).getContext('2d').getImageData(0, 0, 120, 80).data;
    const expected = backingOf(oracle).getContext('2d').getImageData(0, 0, 120, 80).data;

    expect(Buffer.from(actual)).toEqual(Buffer.from(expected));

    executor.dispose();
  });

  it('Canvas prepare 后由后序 participant 拒绝 transaction 时不触碰 committed host', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const failure: ReconcilerCommitTarget = {
      prepare: candidate => {
        if (candidate.revision !== 0) throw new Error('late prepare failed');
        return { commit: () => undefined, rollback: () => undefined, dispose: () => undefined };
      },
      dispose: () => undefined,
    };
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host, { probe: failure });
    const previousRead = handle.read();

    expect(drawImage).toHaveBeenCalledTimes(1);

    expect(() => session.replace(scene('#22c55e'))).toThrow();
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(handle.read()).toBe(previousRead);

    session.dispose();
  });

  it('Canvas paint 中途失败会恢复旧 bitmap 与 committed read', () => {
    let connectedPaintCount = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) {
            return () => {
              connectedPaintCount += 1;
              if (connectedPaintCount === 2) throw new Error('host draw failed after clear');
            };
          }

          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host);
    const previousRead = handle.read();

    expect(() => session.replace(scene('#22c55e'))).toThrow();
    expect(connectedPaintCount).toBe(3);
    expect(handle.read()).toBe(previousRead);

    session.dispose();
  });

  it('Canvas host bitmap resize 后 config-only update 强制 full repaint', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { session } = createSession('canvas', host);

    expect(drawImage).toHaveBeenCalledTimes(1);

    host.width = 300;
    session.updateConfig({});

    expect(drawImage).toHaveBeenCalledTimes(2);

    session.dispose();
  });

  it('Canvas config size 在同一 session 内提交并强制 full repaint', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    document.body.appendChild(host);
    const { session } = createSession('canvas', host, { config: { width: 200, height: 100 } });

    expect([host.width, host.height]).toEqual([200, 100]);
    expect(drawImage).toHaveBeenCalledTimes(1);

    session.updateConfig({ width: 300, height: 120 });

    expect([host.width, host.height]).toEqual([300, 120]);
    expect(drawImage).toHaveBeenCalledTimes(2);

    session.dispose();
  });

  it('Canvas 省略 DPR 时在 renderer 创建时捕获 ambient 值', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio');
    Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 1 });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    document.body.appendChild(host);
    const { session } = createSession('canvas', host, {
      config: { width: 100, height: 50 },
      useAmbientDevicePixelRatio: true,
    });

    expect([host.width, host.height]).toEqual([100, 50]);

    Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 2 });
    session.updateConfig({
      width: 100,
      height: 50,
    });

    expect([host.width, host.height]).toEqual([100, 50]);

    session.dispose();
    if (descriptor === undefined) Reflect.deleteProperty(globalThis, 'devicePixelRatio');
    else Object.defineProperty(globalThis, 'devicePixelRatio', descriptor);
  });

  it('Canvas config size commit 被后序 participant 拒绝时恢复旧尺寸与像素', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    let initial = true;
    const failure: ReconcilerCommitTarget = {
      prepare: () => ({
        commit: () => {
          if (initial) initial = false;
          else throw new Error('late commit failed');
        },
        rollback: () => undefined,
        dispose: () => undefined,
      }),
      dispose: () => undefined,
    };
    const host = document.createElement('canvas');
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host, {
      config: { width: 200, height: 100 },
      probe: failure,
    });
    const previous = handle.read();

    expect(() => session.updateConfig({ width: 300, height: 120 })).toThrow();
    expect([host.width, host.height]).toEqual([200, 100]);
    expect(handle.read()).toBe(previous);

    session.dispose();
  });
});

describe('Canvas 事务回滚与宿主样式失效守卫（L-03 / L-07）', () => {
  it('L-03：首挂前已有内容的宿主在 commit 失败回滚时恢复原尺寸与原像素', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const backings = new WeakMap<HTMLCanvasElement, NapiCanvas>();
    const backingOf = (element: HTMLCanvasElement): NapiCanvas => {
      const existing = backings.get(element);
      if (existing !== undefined && existing.width === element.width && existing.height === element.height)
        return existing;
      const backing = createCanvas(Math.max(1, element.width), Math.max(1, element.height));
      backings.set(element, backing);
      return backing;
    };

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const ctx = backingOf(this).getContext('2d');
      return new Proxy(ctx as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') {
            return (source: CanvasImageSource, ...args: Array<unknown>) =>
              Reflect.apply(Reflect.get(target, key) as (...v: Array<unknown>) => unknown, target, [
                source instanceof HTMLCanvasElement ? backingOf(source) : source,
                ...args,
              ]);
          }
          const value = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set: (target, key, value) => Reflect.set(target, key, value, target),
      });
    });

    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    const preCtx = host.getContext('2d')!;
    preCtx.fillStyle = '#00ff00';
    preCtx.fillRect(0, 0, 40, 40);
    const beforePixels = Buffer.from(backingOf(host).getContext('2d').getImageData(0, 0, 40, 40).data);

    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });
    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root: createSceneIdentity(['root']),
      scene: {
        layout: { x: 0, y: 0, width: 80, height: 80 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [{ type: 'rect', x: 0, y: 0, width: 80, height: 80, fill: '#ff0000' }],
      },
      topology: [
        {
          identity: createSceneIdentity(['r']),
          semanticOwner: createSceneIdentity(['r']),
          parent: createSceneIdentity(['root']),
          primitivePath: ['primitives', 0],
        },
      ],
    };

    const prepared = executor.prepare(snapshotMessage(snap), {});
    prepared.commit();
    expect(host.width).toBe(80);
    prepared.rollback();
    prepared.dispose();

    expect(host.width).toBe(40);
    expect(host.height).toBe(40);
    expect(Buffer.from(backingOf(host).getContext('2d').getImageData(0, 0, 40, 40).data)).toEqual(beforePixels);

    executor.dispose();
  });

  it('L-07：实体更新期间宿主 currentColor 变化时放弃 dirty 复用并执行全量重绘', () => {
    let hostColor = 'rgb(255, 0, 0)';
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
      () => ({ color: hostColor, fontFamily: 'sans-serif' }) as CSSStyleDeclaration,
    );
    const drawImageArgCounts: Array<number> = [];
    const filledRects: Array<{ x: number; fillStyle: unknown }> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      let lastRectX = -1;
      const state = { canvas: this, globalAlpha: 1, fillStyle: '' as unknown };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'rect') {
            return (x: number) => {
              lastRectX = x;
            };
          }
          if (key === 'fillRect') {
            return (x: number) => {
              filledRects.push({ x, fillStyle: state.fillStyle });
            };
          }
          if (key === 'fill') {
            return () => {
              filledRects.push({ x: lastRectX, fillStyle: state.fillStyle });
            };
          }
          if (key === 'drawImage') {
            return (...args: Array<unknown>) => {
              drawImageArgCounts.push(args.length);
            };
          }
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    const root = createSceneIdentity(['root']);
    const idA = createSceneIdentity(['a']);
    const idB = createSceneIdentity(['b']);
    const makeSnap = (revision: number, xA: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 50 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'rect', id: 'a', x: xA, y: 0, width: 10, height: 10, fill: 'currentColor' },
          { type: 'rect', id: 'b', x: 80, y: 0, width: 10, height: 10, fill: 'currentColor' },
        ],
      },
      topology: [
        { identity: idA, semanticOwner: idA, parent: root, primitivePath: ['primitives', 0], publicId: 'a' },
        { identity: idB, semanticOwner: idB, parent: root, primitivePath: ['primitives', 1], publicId: 'b' },
      ],
    });

    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 50;
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });
    const s0 = makeSnap(0, 0);
    const p0 = executor.prepare(snapshotMessage(s0), {});
    p0.commit();
    p0.dispose();

    drawImageArgCounts.length = 0;
    filledRects.length = 0;
    hostColor = 'rgb(0, 0, 255)';
    const s1 = makeSnap(1, 5);
    const p1 = executor.prepare(
      { kind: 'patch', baseRevision: 0, revision: 1, patches: [updatePrimitive(idA, idA, s1.scene.primitives[0])] },
      {},
    );
    p1.commit();
    p1.dispose();

    // 宿主样式变化触发全量位图交换（drawImage(bitmap, 0, 0) 为 3 参），且未改动的第二个图元 b(x=80) 亦以新蓝色重绘
    expect(drawImageArgCounts.length).toBeGreaterThan(0);
    expect(drawImageArgCounts.every(count => count === 3)).toBe(true);
    expect(filledRects).toContainEqual({ x: 80, fillStyle: 'rgb(0, 0, 255)' });

    executor.dispose();
  });
});

describe('Canvas 主题监听（themeObserver）重绘与释放', () => {
  it('documentElement 主题属性变更时触发静态场景全量重绘并刷新 hostStyle，dispose 后断开监听', async () => {
    let theme = { color: 'rgb(15, 23, 42)', accent: '#f8fafc' };
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
      () =>
        ({
          color: theme.color,
          fontFamily: 'sans-serif',
          getPropertyValue: (name: string) => (name === '--accent' ? theme.accent : ''),
        }) as unknown as CSSStyleDeclaration,
    );
    const fillStyles: Array<unknown> = [];
    const strokeStyles: Array<unknown> = [];
    const hostDrawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage' && this.isConnected) return hostDrawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'fillStyle') fillStyles.push(value);
          if (key === 'strokeStyle') strokeStyles.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });

    const observeSpy = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnectSpy = vi.spyOn(MutationObserver.prototype, 'disconnect');

    const host = document.createElement('canvas');
    host.width = 120;
    host.height = 60;
    document.body.appendChild(host);
    const { session } = createSession('canvas', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'themed',
            position: [0, 0],
            style: { fill: 'var(--accent)', stroke: 'currentColor' },
          },
        ],
      },
    });

    try {
      expect(observeSpy).toHaveBeenCalledWith(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-theme', 'style'],
      });
      expect(fillStyles).toContain('#f8fafc');
      expect(strokeStyles).toContain('rgb(15, 23, 42)');
      expect(hostDrawImage).toHaveBeenCalledTimes(1);

      fillStyles.length = 0;
      strokeStyles.length = 0;
      hostDrawImage.mockClear();
      theme = { color: 'rgb(248, 250, 252)', accent: '#0f172a' };
      document.documentElement.setAttribute('data-theme', 'dark');
      await Promise.resolve();

      expect(hostDrawImage).toHaveBeenCalledTimes(1);
      expect(fillStyles).toContain('#0f172a');
      expect(strokeStyles).toContain('rgb(248, 250, 252)');

      // committed.hostStyle 已随 redraw 同步，后续空配置提交复用已更新位图而不重复全量重绘
      hostDrawImage.mockClear();
      session.updateConfig({});
      expect(hostDrawImage).not.toHaveBeenCalled();

      session.dispose();
      expect(disconnectSpy).toHaveBeenCalledTimes(1);

      fillStyles.length = 0;
      hostDrawImage.mockClear();
      theme = { color: 'rgb(1, 2, 3)', accent: '#123456' };
      document.documentElement.setAttribute('data-theme', 'light');
      await Promise.resolve();

      expect(hostDrawImage).not.toHaveBeenCalled();
      expect(fillStyles).toEqual([]);
    } finally {
      document.documentElement.removeAttribute('data-theme');
      session.dispose();
    }
  });

  it('动画场景下 documentElement 主题变化通过现有动画控制器重绘当前帧', async () => {
    let theme = { color: 'rgb(10, 20, 30)', accent: '#eeeeee' };
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
      () =>
        ({
          color: theme.color,
          fontFamily: 'sans-serif',
          getPropertyValue: (name: string) => (name === '--accent' ? theme.accent : ''),
        }) as unknown as CSSStyleDeclaration,
    );
    const fillStyles: Array<unknown> = [];
    const strokeStyles: Array<unknown> = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'fillStyle') fillStyles.push(value);
          if (key === 'strokeStyle') strokeStyles.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });

    const host = document.createElement('canvas');
    host.width = 120;
    host.height = 60;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'themed-anim',
            position: [0, 0],
            style: { fill: 'var(--accent)', stroke: 'currentColor' },
            animations: [
              {
                property: 'opacity',
                keyframes: [
                  { at: 0, value: 0.5 },
                  { at: 1, value: 1 },
                ],
                duration: 300,
                trigger: 'manual',
              },
            ],
          },
        ],
      },
    });

    try {
      const initialControls = handle.read().animation;
      expect(initialControls).toBeDefined();
      expect(fillStyles).toContain('#eeeeee');

      fillStyles.length = 0;
      strokeStyles.length = 0;
      theme = { color: 'rgb(200, 210, 220)', accent: '#111111' };
      document.documentElement.classList.add('dark');
      await Promise.resolve();

      expect(handle.read().animation).toBe(initialControls);
      expect(fillStyles).toContain('#111111');
      expect(strokeStyles).toContain('rgb(200, 210, 220)');
    } finally {
      document.documentElement.classList.remove('dark');
      session.dispose();
    }
  });
});
