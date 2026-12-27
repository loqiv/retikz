// @vitest-environment jsdom
import type { ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { SceneCommit } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { HydrationAnimationControls } from '../../src/_hydration';
import type { SceneRuntimeSnapshot } from '../../src/runtime';
import { createBuiltinCanvasRenderer } from '../../src/runtime/canvas';
import {
  animatedScene,
  canvasLifecycleScene,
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

describe('内置 Canvas 渲染器：动画时钟与事务恢复', () => {
  it('Canvas clock cleanup 失败时仍释放 visibility listener 并只重试失败 clock', () => {
    const animated: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'visible',
          position: [0, 0],
          animations: [
            {
              property: 'opacity',
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
              duration: 300,
              trigger: 'visible',
            },
          ],
        },
        {
          type: 'node',
          id: 'autoplay',
          position: [40, 0],
          animations: [
            {
              property: 'opacity',
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
              duration: 300,
            },
          ],
        },
      ],
    };
    const snapshot = createCorePair(scene('#ef4444'), animated).next;
    let frameSequence = 0;
    let clockFrame: number | undefined;
    let rejectClockCleanup = true;
    const requestFrame = vi.fn(() => ++frameSequence);
    const cancelFrame = vi.fn((frame: number) => {
      if (frame === clockFrame && rejectClockCleanup) {
        rejectClockCleanup = false;
        throw new Error('clock cleanup rejected');
      }
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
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
    const remove = vi.spyOn(window, 'removeEventListener');

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

      const mount = executor.prepare(snapshotMessage(snapshot), {});
      mount.commit();
      mount.dispose();
      clockFrame = requestFrame.mock.results.at(-1)?.value;
      if (clockFrame === undefined) throw new Error('expected active Canvas animation clock');

      expect(() => executor.dispose()).toThrow('clock cleanup rejected');
      expect(remove.mock.calls.some(([type]) => type === 'scroll')).toBe(true);
      expect(remove.mock.calls.some(([type]) => type === 'resize')).toBe(true);
      expect(() => executor.dispose()).not.toThrow();
      expect(() => executor.dispose()).not.toThrow();
      expect(cancelFrame.mock.calls.filter(([frame]) => frame === clockFrame)).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas animation dispose 同步重入时不重复取消 clock frame', () => {
    const snapshot = createCorePair(scene('#ef4444'), canvasLifecycleScene(300)).next;
    let frameSequence = 0;
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const requestFrame = vi.fn(() => ++frameSequence);
    const cancelFrame = vi.fn((frame: number) => {
      void frame;
      controlsRef.current?.dispose();
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(snapshot), {});
    mount.commit();
    mount.dispose();
    const controls = executor.read().animation;
    controlsRef.current = controls;

    expect(() => controls?.dispose()).not.toThrow();
    expect(cancelFrame).toHaveBeenCalledTimes(2);
    expect(new Set(cancelFrame.mock.calls.map(([frame]) => frame)).size).toBe(2);

    executor.dispose();
    vi.unstubAllGlobals();
  });

  it('Canvas clock replacement 清理同步重入 dispose 后不再创建新 clock', () => {
    const current = createCorePair(scene('#ef4444'), canvasLifecycleScene(300)).next;
    const next: SceneRuntimeSnapshot = {
      ...current,
      revision: current.revision + 1,
    };
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [],
      root: { layout: { ...current.scene.layout, x: current.scene.layout.x + 1 } },
    };
    let frameSequence = 0;
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const requestFrame = vi.fn(() => ++frameSequence);
    const cancelFrame = vi.fn(() => controlsRef.current?.dispose());
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(current), {});
      mount.commit();
      mount.dispose();
      const controls = executor.read().animation;
      controlsRef.current = controls;
      const prepared = executor.prepare(patch, {});
      const requestedBeforeCommit = requestFrame.mock.calls.length;

      expect(() => prepared.commit()).not.toThrow();
      expect(requestFrame).toHaveBeenCalledTimes(requestedBeforeCommit);
      expect(controls?.isRunning).toBe(false);

      prepared.dispose();

      expect(() => executor.dispose()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas candidate animation cleanup 跨 rollback/token 连续失败后由 renderer dispose 重试', () => {
    const pair = createCorePair(canvasLifecycleScene(300), canvasLifecycleScene(600));
    let frameSequence = 0;
    const candidateFrameRef: { current?: number } = {};
    const requestFrame = vi.fn(() => ++frameSequence);
    const cancelFrame = vi.fn((frame: number) => {
      if (
        frame === candidateFrameRef.current &&
        cancelFrame.mock.calls.filter(([value]) => value === frame).length <= 2
      ) {
        throw new Error(`candidate clock cleanup rejected ${String(cancelFrame.mock.calls.length)}`);
      }
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(pair.current), {});
    mount.commit();
    mount.dispose();
    const originalAdd = host.addEventListener.bind(host);
    vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'click') throw new Error('candidate hydration rejected');
      originalAdd(type, listener, options);
    });
    const prepared = executor.prepare(pair.patch, {
      animation: { enabled: true },
      handlerContributions: [{ registration: 1, handlers: { visible: { click: vi.fn() } } }],
    });

    expect(() => prepared.commit()).toThrow('candidate hydration rejected');

    const candidateFrame = requestFrame.mock.results.at(-1)?.value;
    if (candidateFrame === undefined) throw new Error('expected candidate Canvas clock frame');

    candidateFrameRef.current = candidateFrame;

    expect(() => prepared.rollback()).toThrow();
    expect(() => prepared.dispose()).toThrow();
    expect(() => executor.dispose()).not.toThrow();
    expect(cancelFrame.mock.calls.filter(([frame]) => frame === candidateFrame)).toHaveLength(3);

    vi.unstubAllGlobals();
  });

  it('Canvas previous animation suspend 失败后 rollback 恢复 committed running state', () => {
    const pair = createCorePair(canvasLifecycleScene(300), canvasLifecycleScene(600));
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(pair.current), {});
    mount.commit();
    mount.dispose();
    const previousControls = executor.read().animation;

    expect(previousControls?.isRunning).toBe(true);

    const originalRemove = window.removeEventListener.bind(window);
    let rejectScrollRemoval = true;
    vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'scroll' && rejectScrollRemoval) {
        rejectScrollRemoval = false;
        throw new Error('previous visibility suspend rejected');
      }

      originalRemove(type, listener, options);
    });
    const prepared = executor.prepare(pair.patch, { animation: { enabled: true } });

    expect(() => prepared.commit()).toThrow('previous visibility suspend rejected');
    expect(() => prepared.rollback()).not.toThrow();

    prepared.dispose();

    expect(executor.read().animation).toBe(previousControls);
    expect(previousControls?.isRunning).toBe(true);

    executor.dispose();
    vi.unstubAllGlobals();
  });

  it('Canvas rollback visibility listener 注册同步 dispose 后不泄漏 listener 或重启 clock', () => {
    const pair = createCorePair(canvasLifecycleScene(300), canvasLifecycleScene(600));
    let frameSequence = 0;
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => ++frameSequence),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const activeScrollListeners = new Set<EventListenerOrEventListenerObject>();
    const originalWindowAdd = window.addEventListener.bind(window);
    const originalWindowRemove = window.removeEventListener.bind(window);
    let reenterOnScrollRegistration = false;
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'scroll' && reenterOnScrollRegistration) {
        reenterOnScrollRegistration = false;
        controlsRef.current?.dispose();
      }

      originalWindowAdd(type, listener, options);
      if (type === 'scroll') activeScrollListeners.add(listener);
    });
    vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
      originalWindowRemove(type, listener, options);
      if (type === 'scroll') activeScrollListeners.delete(listener);
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(pair.current), {});
      mount.commit();
      mount.dispose();
      const previousControls = executor.read().animation;
      controlsRef.current = previousControls;
      const originalHostAdd = host.addEventListener.bind(host);
      vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
        if (type === 'click') throw new Error('candidate hydration rejected');
        originalHostAdd(type, listener, options);
      });
      const prepared = executor.prepare(pair.patch, {
        animation: { enabled: true },
        handlerContributions: [{ registration: 1, handlers: { visible: { click: vi.fn() } } }],
      });

      expect(() => prepared.commit()).toThrow('candidate hydration rejected');

      reenterOnScrollRegistration = true;

      expect(() => prepared.rollback()).not.toThrow();

      expect(activeScrollListeners.size).toBe(0);
      expect(previousControls?.isRunning).toBe(false);

      prepared.dispose();

      expect(() => executor.dispose()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas public pause 失败时保留 coarse play intent', () => {
    const current = createCorePair(scene('#ef4444'), animatedScene('#22c55e', 'manual')).next;
    const next: SceneRuntimeSnapshot = {
      ...current,
      revision: current.revision + 1,
    };
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [],
    };
    let frameSequence = 0;
    let rejectPause = false;
    const requestFrame = vi.fn(() => ++frameSequence);
    const cancelFrame = vi.fn(() => {
      if (rejectPause) {
        rejectPause = false;
        throw new Error('public pause rejected');
      }
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(current), {});
      mount.commit();
      mount.dispose();
      const controls = executor.read().animation;
      controls?.play();
      rejectPause = true;

      expect(() => controls?.pause()).toThrow('public pause rejected');
      expect(controls?.isRunning).toBe(true);

      const prepared = executor.prepare(patch, {});

      prepared.commit();

      expect(controls?.isRunning).toBe(true);

      prepared.dispose();
      executor.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas clock pause 取消失败后 rollback 不会遗留两条 rAF 链', () => {
    const pair = createCorePair(canvasLifecycleScene(300), canvasLifecycleScene(600));
    let frameSequence = 0;
    let previousClockFrame: number | undefined;
    let rejectPreviousClockCleanup = true;
    const pendingFrames = new Map<number, FrameRequestCallback>();
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      const frame = ++frameSequence;
      pendingFrames.set(frame, callback);
      return frame;
    });
    const cancelFrame = vi.fn((frame: number) => {
      if (frame === previousClockFrame && rejectPreviousClockCleanup) {
        rejectPreviousClockCleanup = false;
        throw new Error('previous clock pause rejected');
      }

      pendingFrames.delete(frame);
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(pair.current), {});
      mount.commit();
      mount.dispose();
      const previousControls = executor.read().animation;
      previousClockFrame = requestFrame.mock.results[1]?.value;
      if (previousClockFrame === undefined) throw new Error('expected committed Canvas clock frame');

      const previousTick = pendingFrames.get(previousClockFrame);
      if (previousTick === undefined) throw new Error('expected pending Canvas clock callback');

      const prepared = executor.prepare(pair.patch, { animation: { enabled: true } });

      expect(() => prepared.commit()).toThrow('previous clock pause rejected');
      expect(() => prepared.rollback()).not.toThrow();
      expect(pendingFrames.size).toBe(2);

      pendingFrames.delete(previousClockFrame);
      previousTick(0);

      expect(pendingFrames.size).toBe(2);
      expect(previousControls?.isRunning).toBe(true);

      prepared.dispose();
      executor.dispose();

      expect(pendingFrames.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas clock replacement 恢复也失败时保留 trigger primary 并由 rollback 重试', () => {
    const current = createCorePair(scene('#ef4444'), canvasLifecycleScene(300)).next;
    const next: SceneRuntimeSnapshot = {
      ...current,
      revision: current.revision + 1,
    };
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [],
      root: { layout: { ...current.scene.layout, x: current.scene.layout.x + 1 } },
    };
    let frameSequence = 0;
    const visibilityFrameRef: { current?: number } = {};
    let clockCleanupRejects = 2;
    const requestFrame = vi.fn(() => ++frameSequence);
    const cancelFrame = vi.fn((frame: number) => {
      if (frame === visibilityFrameRef.current && clockCleanupRejects > 0) {
        const attempt = 3 - clockCleanupRejects;
        clockCleanupRejects -= 1;
        throw new Error(`clock replacement cleanup rejected ${String(attempt)}`);
      }
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    const previousControls = executor.read().animation;
    const visibilityFrame = requestFrame.mock.results[0]?.value;
    if (visibilityFrame === undefined) throw new Error('expected committed Canvas visibility frame');

    visibilityFrameRef.current = visibilityFrame;
    const prepared = executor.prepare(patch, {});

    expect(() => prepared.commit()).toThrow('clock replacement cleanup rejected 1');

    let rollbackFailure: unknown;

    try {
      prepared.rollback();
    } catch (cause) {
      rollbackFailure = cause;
    }

    expect(rollbackFailure).toBeUndefined();
    expect(cancelFrame.mock.calls.filter(([frame]) => frame === visibilityFrame)).toHaveLength(3);

    prepared.dispose();

    expect(executor.read().animation).toBe(previousControls);

    executor.dispose();
    vi.unstubAllGlobals();
  });

  it('Canvas root animation descriptor 变化只重启 root timeline，并保留未变 occurrence clock', () => {
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const alphaValues: Array<number> = [];
    const scaleCalls: Array<ReadonlyArray<number>> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      const alphaStack: Array<number> = [];

      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'save') return () => alphaStack.push(target.globalAlpha);
          if (key === 'restore') return () => (target.globalAlpha = alphaStack.pop() ?? 1);
          if (key === 'scale') return (...args: Array<number>) => scaleCalls.push(args);
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'globalAlpha' && typeof value === 'number') alphaValues.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const root = createSceneIdentity(['root']);
    const identity = createSceneIdentity(['node']);
    const primitive: ScenePrimitive = {
      type: 'rect',
      id: 'node',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      fill: '#ef4444',
      animations: [
        {
          property: 'opacity',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
          duration: 300,
          trigger: 'manual',
        },
      ],
    };
    const rootAnimation = (duration: number): SceneRuntimeSnapshot['scene']['animations'][number] => ({
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 40] },
        { at: 1, value: [25, 10, 50, 20] },
      ],
      duration,
      trigger: 'load',
    });
    const snapshot = (revision: number, duration: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [rootAnimation(duration)],
        primitives: [primitive],
      },
      topology: [
        {
          identity,
          semanticOwner: identity,
          parent: root,
          primitivePath: ['primitives', 0],
          publicId: 'node',
        },
      ],
    });
    const current = snapshot(0, 300);
    const next = snapshot(1, 600);
    let hydrationAnimation: HydrationAnimationControls | undefined;
    const config = {
      handlerContributions: [
        {
          registration: 1,
          handlers: {
            node: {
              click: (_event: Event, context: { animation: HydrationAnimationControls }) =>
                (hydrationAnimation = context.animation),
            },
          },
        },
      ],
    } as const;
    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
      right: 100,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), config);
    mount.commit();
    mount.dispose();
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    hydrationAnimation?.restart();
    const controls = executor.read().animation;
    controls?.seek(120);
    alphaValues.length = 0;
    scaleCalls.length = 0;

    const prepared = executor.prepare(
      {
        kind: 'patch' as const,
        baseRevision: current.revision,
        revision: next.revision,
        patches: [],
        root: { animations: next.scene.animations },
      },
      config,
    );
    prepared.commit();
    prepared.dispose();

    expect(executor.read().animation).toBe(controls);
    expect(alphaValues.some(value => Math.abs(value - 0.4) < 0.01)).toBe(true);
    expect(scaleCalls.at(-1)).toEqual([1, 1]);

    executor.dispose();
    vi.unstubAllGlobals();
  });

  it('Canvas 静态 entity update 保留 descriptor 未变的 clock time', () => {
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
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
    const pair = createCorePair(animatedScene('#ef4444', 'manual'), animatedScene('#22c55e', 'manual'));
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });
    const mount = executor.prepare(snapshotMessage(pair.current), {});
    mount.commit();
    mount.dispose();
    const before = executor.read().animation;
    expect(before).toBeDefined();
    before?.seek(123);
    const token = executor.prepare(pair.patch, {});
    token.commit();
    token.dispose();
    expect(executor.read().animation?.time).toBe(123);
    fillStyles.length = 0;
    executor.read().animation?.seek(124);
    expect(fillStyles).toContain('#22c55e');
    expect(fillStyles).not.toContain('#ef4444');
    executor.dispose();
  });

  it('Canvas duplicate public id 仍按 identity 重启单 timeline，并刷新 coarse clock envelope', () => {
    const root = createSceneIdentity(['root']);
    const identities = ['node-a', 'node-b'].map(id => createSceneIdentity([id]));
    const primitive = (id: string, index: number, duration: number): ScenePrimitive => ({
      type: 'rect',
      id,
      x: index * 80,
      y: 0,
      width: 40,
      height: 40,
      fill: '#ef4444',
      animations: [
        {
          property: 'opacity',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
          duration,
        },
      ],
    });
    const currentPrimitives = [primitive('duplicate', 0, 300), primitive('duplicate', 1, 300)];
    const nextPrimitives = [currentPrimitives[0], primitive('duplicate', 1, 600)];
    const snapshot = (revision: number, primitives: Array<ScenePrimitive>): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 240, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives,
      },
      topology: primitives.map((item, index) => ({
        identity: identities[index],
        semanticOwner: identities[index],
        parent: root,
        primitivePath: ['primitives', index],
        publicId: item.id,
      })),
    });
    const current = snapshot(0, currentPrimitives);
    const next = snapshot(1, nextPrimitives);
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [updatePrimitive(identities[1], identities[1], nextPrimitives[1])],
    };
    let now = 0;
    const frames: Array<FrameRequestCallback> = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => (frames.push(callback), frames.length)),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const alphas: Array<number> = [];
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
          if (key === 'globalAlpha' && typeof value === 'number') alphas.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 240;
    host.height = 100;
    document.body.appendChild(host);
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    const controls = executor.read().animation;
    controls?.seek(123);
    const prepared = executor.prepare(patch, {});
    prepared.commit();
    prepared.dispose();

    expect(executor.read().animation).toBe(controls);
    expect(controls?.time).toBe(123);

    alphas.length = 0;
    controls?.seek(124);

    expect(alphas.some(alpha => alpha < 0.01)).toBe(true);
    expect(alphas.some(alpha => Math.abs(alpha - 124 / 300) < 0.01)).toBe(true);

    alphas.length = 0;
    now = 400;
    frames.at(-1)?.(now);

    expect(controls?.time).toBe(524);
    expect(alphas.some(alpha => Math.abs(alpha - 1) < 0.01)).toBe(true);
    expect(alphas.some(alpha => Math.abs(alpha - 401 / 600) < 0.01)).toBe(true);

    executor.dispose();
  });

  it('Canvas anonymous occurrence descriptor 变化只重启自身 timeline', () => {
    const root = createSceneIdentity(['root']);
    const identities = ['a', 'b'].map(id => createSceneIdentity([id]));
    const primitive = (index: number, duration: number): ScenePrimitive => ({
      type: 'rect',
      x: index * 40,
      y: 0,
      width: 20,
      height: 20,
      animations: [
        {
          property: 'opacity',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
          duration,
        },
      ],
    });
    const currentPrimitives = [primitive(0, 300), primitive(1, 300)];
    const nextPrimitives = [currentPrimitives[0], primitive(1, 600)];
    const snapshot = (revision: number, primitives: Array<ScenePrimitive>): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives,
      },
      topology: primitives.map((_item, index) => ({
        identity: identities[index],
        semanticOwner: identities[index],
        parent: root,
        primitivePath: ['primitives', index],
      })),
    });
    const current = snapshot(0, currentPrimitives);
    const next = snapshot(1, nextPrimitives);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const alphas: Array<number> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'globalAlpha' && typeof value === 'number') alphas.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 40;
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    const controls = executor.read().animation;
    controls?.seek(123);
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [updatePrimitive(identities[1], identities[1], nextPrimitives[1])],
    };
    const prepared = executor.prepare(patch, {});
    prepared.commit();
    prepared.dispose();
    alphas.length = 0;
    controls?.seek(124);

    expect(alphas.some(alpha => alpha < 0.01)).toBe(true);
    expect(alphas.some(alpha => Math.abs(alpha - 124 / 300) < 0.01)).toBe(true);

    executor.dispose();
  });

  it('Canvas finite coarse clock 为重启 occurrence 保留完整 descriptor 时长', () => {
    const root = createSceneIdentity(['root']);
    const identity = createSceneIdentity(['node']);
    const primitive = (duration: number): ScenePrimitive => ({
      type: 'rect',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      animations: [
        {
          property: 'opacity',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
          duration,
        },
      ],
    });
    const snapshot = (revision: number, duration: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [primitive(duration)],
      },
      topology: [{ identity, semanticOwner: identity, parent: root, primitivePath: ['primitives', 0] }],
    });
    const current = snapshot(0, 300);
    const next = snapshot(1, 600);
    let now = 0;
    const frames: Array<FrameRequestCallback> = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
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
        get: (target, key) => (key in target ? Reflect.get(target, key) : vi.fn()),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    const controls = executor.read().animation;
    controls?.seek(250);
    const prepared = executor.prepare(
      {
        kind: 'patch' as const,
        baseRevision: current.revision,
        revision: next.revision,
        patches: [updatePrimitive(identity, identity, next.scene.primitives[0])],
      },
      {},
    );
    prepared.commit();
    prepared.dispose();
    now = 600;
    frames.at(-1)?.(now);

    expect(controls?.time).toBe(850);

    executor.dispose();
  });

  it('Canvas 已结束 autoplay occurrence 变更后重启 coarse clock', () => {
    const root = createSceneIdentity(['root']);
    const identity = createSceneIdentity(['node']);
    const primitive = (duration: number): ScenePrimitive => ({
      type: 'rect',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      animations: [
        {
          property: 'opacity',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
          duration,
        },
      ],
    });
    const snapshot = (revision: number, duration: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [primitive(duration)],
      },
      topology: [{ identity, semanticOwner: identity, parent: root, primitivePath: ['primitives', 0] }],
    });
    const current = snapshot(0, 300);
    const next = snapshot(1, 600);
    let now = 0;
    const frames: Array<FrameRequestCallback> = [];
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key in target ? Reflect.get(target, key) : vi.fn()),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();

    expect(requestFrame).toHaveBeenCalledTimes(1);

    now = 300;
    frames.shift()?.(now);

    expect(executor.read().animation?.isRunning).toBe(false);

    const prepared = executor.prepare(
      {
        kind: 'patch' as const,
        baseRevision: current.revision,
        revision: next.revision,
        patches: [updatePrimitive(identity, identity, next.scene.primitives[0])],
      },
      {},
    );
    prepared.commit();
    prepared.dispose();

    expect(executor.read().animation?.isRunning).toBe(true);
    expect(requestFrame).toHaveBeenCalledTimes(2);

    executor.dispose();
  });

  it('Canvas descriptor 改为 visible 时重建可见性触发集合', () => {
    const root = createSceneIdentity(['root']);
    const identity = createSceneIdentity(['node']);
    const snapshot = (revision: number, trigger: 'manual' | 'visible'): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'node',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            animations: [
              {
                property: 'opacity',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
                duration: 300,
                trigger,
              },
            ],
          },
        ],
      },
      topology: [
        {
          identity,
          semanticOwner: identity,
          parent: root,
          primitivePath: ['primitives', 0],
          publicId: 'node',
        },
      ],
    });
    const current = snapshot(0, 'manual');
    const next = snapshot(1, 'visible');
    const requestFrame = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 40;
    document.body.appendChild(host);
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();

    expect(requestFrame).not.toHaveBeenCalled();

    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [updatePrimitive(identity, identity, next.scene.primitives[0])],
    };
    const prepared = executor.prepare(patch, {});
    prepared.commit();
    prepared.dispose();

    expect(requestFrame).toHaveBeenCalledTimes(1);

    executor.dispose();
  });

  it('Canvas Scene commit 立即按 committed per-identity clock 绘制 host', () => {
    const root = createSceneIdentity(['root']);
    const identity = createSceneIdentity(['node']);
    const primitive = (fill: string): ScenePrimitive => ({
      type: 'rect',
      id: 'node',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      fill,
      animations: [
        {
          property: 'opacity',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
          duration: 300,
          trigger: { onEvent: 'click' },
        },
      ],
    });
    const snapshot = (revision: number, fill: string): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [primitive(fill)],
      },
      topology: [
        {
          identity,
          semanticOwner: identity,
          parent: root,
          primitivePath: ['primitives', 0],
          publicId: 'node',
        },
      ],
    });
    const current = snapshot(0, '#ef4444');
    const next = snapshot(1, '#22c55e');
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const committedAlphas: Array<number> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'globalAlpha' && this.isConnected && typeof value === 'number') committedAlphas.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
      right: 100,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    document.body.appendChild(host);
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(current), {});
    mount.commit();
    mount.dispose();
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    executor.read().animation?.seek(120);
    committedAlphas.length = 0;
    const patch: Extract<SceneCommit, { kind: 'patch' }> = {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [updatePrimitive(identity, identity, next.scene.primitives[0])],
    };
    const prepared = executor.prepare(patch, {});
    prepared.commit();
    prepared.dispose();

    expect(committedAlphas.some(alpha => Math.abs(alpha - 0.4) < 0.01)).toBe(true);

    executor.dispose();
  });

  it('Canvas snapshotAt 只发布静态截帧，不暴露可改写画面的 live controls', () => {
    const requestFrame = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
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
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { handle, session } = createSession('canvas', host, {
      ir: animatedScene('#ef4444', 'manual'),
      config: { animation: { snapshotAt: 150 } },
    });

    expect(handle.read().animation).toBeUndefined();
    expect(requestFrame).not.toHaveBeenCalled();

    session.dispose();
  });
});

describe('Canvas 活动时钟边界守卫（L-19）', () => {
  it('L-19：有限 autoplay 与未激活的无限 manual 轨道共存时，共享时钟在 autoplay 结束时刻自动停止', () => {
    let now = 0;
    const frames: Array<FrameRequestCallback> = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        frames.push(cb);
        return frames.length;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key in target ? Reflect.get(target, key) : vi.fn()),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    const { handle, session } = createSession('canvas', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'auto',
            position: [0, 0],
            animations: [
              {
                property: 'opacity',
                duration: 200,
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
          {
            type: 'node',
            id: 'idle-manual',
            position: [20, 0],
            animations: [
              {
                property: 'opacity',
                duration: 200,
                iterations: 'infinite',
                trigger: 'manual',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
    });

    const controls = handle.read().animation!;
    expect(controls.isRunning).toBe(true);
    now = 250;
    frames.at(-1)?.(now);
    expect(controls.time).toBe(200);
    expect(controls.isRunning).toBe(false);

    session.dispose();
  });

  it('B-07：无限 manual 轨道经 restart → pause → stop 后收缩共享时钟并停止 rAF 空转', () => {
    let now = 0;
    const frames: Array<FrameRequestCallback> = [];
    const requestFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    const cancelFrame = vi.fn();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 40,
      height: 40,
      right: 40,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    let hydrationAnim: HydrationAnimationControls | undefined;
    const { handle, session } = createSession('canvas', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'loop-manual',
            position: [0, 0],
            animations: [
              {
                property: 'opacity',
                duration: 200,
                iterations: 'infinite',
                trigger: 'manual',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      config: {
        handlerContributions: [
          {
            registration: 0,
            handlers: {
              'loop-manual': {
                click: (_event, ctx) => {
                  hydrationAnim = ctx.animation;
                },
              },
            },
          },
        ],
      },
    });

    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 20 }));
    expect(hydrationAnim).toBeDefined();

    const controls = handle.read().animation!;
    hydrationAnim!.restart();
    expect(controls.isRunning).toBe(true);
    const rafCountAfterRestart = requestFrame.mock.calls.length;

    now = 50;
    frames.at(-1)?.(now);
    expect(requestFrame.mock.calls.length).toBeGreaterThan(rafCountAfterRestart);

    hydrationAnim!.pause();
    expect(controls.isRunning).toBe(false);
    const rafCountAfterPause = requestFrame.mock.calls.length;

    hydrationAnim!.stop();
    expect(controls.isRunning).toBe(false);
    expect(requestFrame.mock.calls.length).toBe(rafCountAfterPause);

    session.dispose();
  });

  it('F-04：自动播放重启后暂停无关 ID 保持原时间线偏移，停止无限自动播放立即暂停，暂停的无限手动轨道不污染有限包络', () => {
    const root = createSceneIdentity(['root']);
    const idA = createSceneIdentity(['a']);
    const idB = createSceneIdentity(['b']);
    let now = 0;
    const frames: Array<FrameRequestCallback> = [];
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    // 场景 1：自动播放 A 在 250ms 重启（duration 600 -> 850ms），随后暂停无关 B，A 仍推进到 850ms
    const makePairSnap = (revision: number, durA: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'a',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            fill: '#ef4444',
            animations: [
              {
                property: 'opacity',
                duration: durA,
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
          {
            type: 'rect',
            id: 'b',
            x: 40,
            y: 0,
            width: 20,
            height: 20,
            fill: '#3b82f6',
            animations: [
              {
                property: 'opacity',
                duration: 200,
                trigger: 'manual',
                iterations: 'infinite',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      topology: [
        { identity: idA, semanticOwner: idA, parent: root, primitivePath: ['primitives', 0], publicId: 'a' },
        { identity: idB, semanticOwner: idB, parent: root, primitivePath: ['primitives', 1], publicId: 'b' },
      ],
    });

    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
      right: 100,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    let ctxB: HydrationAnimationControls | undefined;
    const handlerConfig = {
      handlerContributions: [
        {
          registration: 0,
          handlers: {
            b: {
              click: (_e: Event, ctx: { animation: HydrationAnimationControls }) => {
                ctxB = ctx.animation;
              },
            },
          },
        },
      ],
    };
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });
    const s0 = makePairSnap(0, 300);
    const p0 = executor.prepare(snapshotMessage(s0), handlerConfig);
    p0.commit();
    p0.dispose();
    const controls = executor.read().animation!;

    // 启动无限手动 B 后再暂停 B，再于 250ms 修改自动播放 A 到 duration 600（期望终点 850ms）
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 20 }));
    expect(ctxB).toBeDefined();
    ctxB!.play();
    ctxB!.pause();

    controls.seek(250);
    const s1 = makePairSnap(1, 600);
    const p1 = executor.prepare(
      {
        kind: 'patch',
        baseRevision: 0,
        revision: 1,
        patches: [updatePrimitive(idA, idA, s1.scene.primitives[0])],
      },
      handlerConfig,
    );
    p1.commit();
    p1.dispose();

    // 再次暂停 B 触发 syncActiveTimelines：不得丢失 A 的 250ms 偏移，也不得因已暂停的无限 B 导致无限空转
    ctxB!.pause();
    now = 600;
    frames.at(-1)?.(now);
    expect(controls.time).toBe(850);
    expect(controls.isRunning).toBe(false);

    // 停止唯一无限 autoplay 后，时钟立即停止而不是被 sceneAnimationDurationMs 强行保持无限运行
    const sInf: SceneRuntimeSnapshot = {
      revision: 2,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'b',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            fill: '#ef4444',
            animations: [
              {
                property: 'opacity',
                duration: 200,
                iterations: 'infinite',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      topology: [{ identity: idB, semanticOwner: idB, parent: root, primitivePath: ['primitives', 0], publicId: 'b' }],
    };
    const p2 = executor.prepare(snapshotMessage(sInf), handlerConfig);
    p2.commit();
    p2.dispose();
    const infControls = executor.read().animation!;
    expect(infControls.isRunning).toBe(true);
    ctxB = undefined;
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    expect(ctxB).toBeDefined();
    ctxB!.stop();
    expect(infControls.isRunning).toBe(false);

    executor.dispose();
  });

  it('F-05：Canvas 手动动画激活后经全局 pause() 暂停，无关回调提交不得撤销暂停状态', () => {
    const now = 0;
    const frames: Array<FrameRequestCallback> = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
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
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 40,
      height: 40,
      right: 40,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    let hydrationAnim: HydrationAnimationControls | undefined;
    const ir = {
      version: 1 as const,
      type: 'scene' as const,
      children: [
        {
          type: 'node' as const,
          id: 'manual-node',
          position: [0, 0] as [number, number],
          animations: [
            {
              property: 'opacity' as const,
              duration: 500,
              trigger: 'manual' as const,
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
            },
          ],
        },
      ],
    };
    const { handle, session } = createSession('canvas', host, {
      ir,
      config: {
        handlerContributions: [
          {
            registration: 0,
            handlers: {
              'manual-node': {
                click: (_event, ctx) => {
                  hydrationAnim = ctx.animation;
                },
              },
            },
          },
        ],
      },
    });

    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 20 }));
    expect(hydrationAnim).toBeDefined();
    const controls = handle.read().animation!;

    hydrationAnim!.play();
    expect(controls.isRunning).toBe(true);

    controls.pause();
    expect(controls.isRunning).toBe(false);

    // 仅更新无关回调：复用动画控制器时不得恢复播放
    session.updateConfig({
      handlerContributions: [
        {
          registration: 1,
          handlers: {
            'manual-node': {
              click: () => undefined,
            },
          },
        },
      ],
    });
    expect(handle.read().animation?.isRunning).toBe(false);

    session.dispose();
  });

  it('F-09：移除静态图元时候选状态同步裁剪已退役 token，不在 timelineEndByToken 或 clockStore 中残留', async () => {
    const { createCanvasAnimationOccurrenceIndex, prepareCandidateOccurrenceState, refreshOccurrenceTimelineEnds } =
      await import('../../src/runtime/canvas/animation-index');
    const { IdClockStore } = await import('../../src/_animation');

    const root = createSceneIdentity(['root']);
    const animId = createSceneIdentity(['anim']);
    const staticId = createSceneIdentity(['static']);
    const animPrim: ScenePrimitive = {
      type: 'rect',
      id: 'anim',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      animations: [
        {
          property: 'opacity',
          duration: 300,
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
        },
      ],
    };
    const staticPrim: ScenePrimitive = { type: 'rect', id: 'static', x: 20, y: 0, width: 10, height: 10 };
    const snap0: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 50, height: 20 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [animPrim, staticPrim],
      },
      topology: [
        { identity: animId, semanticOwner: animId, parent: root, primitivePath: ['primitives', 0], publicId: 'anim' },
        {
          identity: staticId,
          semanticOwner: staticId,
          parent: root,
          primitivePath: ['primitives', 1],
          publicId: 'static',
        },
      ],
    };
    const snap1: SceneRuntimeSnapshot = {
      revision: 1,
      root,
      scene: { ...snap0.scene, primitives: [animPrim] },
      topology: [snap0.topology[0]],
    };

    let seq = 0;
    const alloc = () => `t-${seq++}`;
    const index0 = createCanvasAnimationOccurrenceIndex(snap0, undefined, alloc);
    const clockStore = new IdClockStore();
    const staticToken = index0.tokenByIdentity.get(staticId)!;
    const animToken = index0.tokenByIdentity.get(animId)!;
    clockStore.play(staticToken, 0);

    const timelineEnds = new Map<string, number | null>();
    refreshOccurrenceTimelineEnds({
      snapshot: snap0,
      occurrenceIndex: index0,
      clockStore,
      timelineEndByToken: timelineEnds,
      currentTime: 0,
      includeManual: false,
    });
    // 静态图元不写入 timelineEnds
    expect([...timelineEnds.keys()]).toEqual([animToken]);

    const candidate = prepareCandidateOccurrenceState({
      nextSnapshot: snap1,
      diff: { rootChanged: false, changes: [] },
      committedIndex: index0,
      committedClockStore: clockStore,
      committedTimelineEnds: timelineEnds,
      committedConsumedVisibleTokens: new Set([staticToken]),
      committedRootStart: 0,
      candidateTime: 50,
      includeManual: false,
      allocateToken: alloc,
    });

    expect(candidate.clockStore.isActive(staticToken)).toBe(false);
    expect(candidate.clockStore.capture()).toEqual([]);
    expect([...candidate.timelineEndByToken.keys()]).toEqual([animToken]);
    expect(candidate.consumedVisibleTokens.has(staticToken)).toBe(false);
  });

  it('D-07 & F-12：Canvas 捕获的按 ID 控制器跨提交后仍操作当前 committed 时钟，且实时帧透传最新 onWarn', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const now = 0;
    const frames: Array<FrameRequestCallback> = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const alphaValues: Array<number> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      const stack: Array<number> = [];
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'save') return () => stack.push(target.globalAlpha);
          if (key === 'restore') return () => (target.globalAlpha = stack.pop() ?? 1);
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'globalAlpha' && typeof value === 'number') alphaValues.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });

    const makeSnap = (revision: number, fill: string): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'box',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            fill,
            animations: [
              {
                property: 'opacity',
                duration: 200,
                trigger: 'manual',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
              {
                property: 'pathDraw',
                duration: 200,
                trigger: 'manual',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });

    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 40,
      height: 40,
      right: 40,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    let capturedAnim: HydrationAnimationControls | undefined;
    const warn1 = vi.fn();
    const warn2 = vi.fn();
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });

    const p0 = executor.prepare(snapshotMessage(makeSnap(0, '#f00')), {
      onWarn: warn1,
      handlerContributions: [
        {
          registration: 0,
          handlers: {
            box: {
              click: (_e, ctx) => {
                capturedAnim = ctx.animation;
              },
            },
          },
        },
      ],
    });
    p0.commit();
    p0.dispose();

    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    expect(capturedAnim).toBeDefined();

    // 更新场景并更换 onWarn，复用动画控制器（会替换 committed.clockStore 与 committed.onWarn）
    const s1 = makeSnap(1, '#0f0');
    const p1 = executor.prepare(
      {
        kind: 'patch',
        baseRevision: 0,
        revision: 1,
        patches: [updatePrimitive(boxId, boxId, s1.scene.primitives[0])],
      },
      { onWarn: warn2 },
    );
    p1.commit();
    p1.dispose();

    // 旧帧捕获的 capturedAnim 应作用于新 committed.clockStore，且实时帧把告警发往 warn2（不发给 warn1）
    warn1.mockClear();
    warn2.mockClear();
    alphaValues.length = 0;
    capturedAnim!.seek(100);
    expect(alphaValues.some(value => Math.abs(value - 0.5) < 0.01)).toBe(true);
    expect(warn1).not.toHaveBeenCalled();
    expect(warn2).toHaveBeenCalled();

    executor.dispose();
  });

  it('D-04：Canvas 单事件触发仅激活对应触发器轨道、不连带激活 manual/其他事件轨道，并对不支持事件名告警', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const observedLineWidths: Array<number> = [];
    const observedAlphas: Array<number> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1, lineWidth: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'globalAlpha' && typeof value === 'number') observedAlphas.push(value);
          if (key === 'lineWidth' && typeof value === 'number') observedLineWidths.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });

    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'box',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            fill: '#ef4444',
            stroke: '#111',
            strokeWidth: 2,
            animations: [
              {
                property: 'opacity',
                duration: 200,
                trigger: { onEvent: 'click' },
                keyframes: [
                  { at: 0, value: 0.2 },
                  { at: 1, value: 1 },
                ],
              },
              {
                property: 'strokeWidth',
                duration: 200,
                trigger: 'manual',
                keyframes: [
                  { at: 0, value: 16 },
                  { at: 1, value: 20 },
                ],
              },
              {
                property: 'opacity',
                duration: 200,
                trigger: { onEvent: 'focus' },
                keyframes: [
                  { at: 0, value: 0.5 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    };

    const onWarn = vi.fn();
    const host = document.createElement('canvas');
    host.width = 40;
    host.height = 40;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 40,
      height: 40,
      right: 40,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });
    const mount = executor.prepare(snapshotMessage(snap), { onWarn });
    mount.commit();
    mount.dispose();

    expect(onWarn).toHaveBeenCalledWith(
      expect.objectContaining({ backend: 'canvas', feature: 'animation', message: expect.stringContaining('focus') }),
    );

    observedAlphas.length = 0;
    observedLineWidths.length = 0;
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));

    // click 激活了 opacity=0.2，但未激活 manual 的 strokeWidth=16
    expect(observedAlphas).toContain(0.2);
    expect(observedLineWidths).not.toContain(16);
    expect(observedLineWidths).toContain(2);

    executor.dispose();
  });

  it('D-06：Canvas 全局 AnimationControls play()/seek() 驱动 manual 图元与 manual 根镜头轨道', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const observedAlphas: Array<number> = [];
    const observedScales: Array<readonly [number, number]> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'scale') return (sx: number, sy: number) => observedScales.push([sx, sy]);
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => {
          if (key === 'globalAlpha' && typeof value === 'number') observedAlphas.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });

    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [
          {
            property: 'viewBox',
            duration: 200,
            trigger: 'manual',
            keyframes: [
              { at: 0, value: [0, 0, 100, 100] },
              { at: 1, value: [0, 0, 50, 50] },
            ],
          },
        ],
        primitives: [
          {
            type: 'rect',
            id: 'box',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            fill: '#ef4444',
            animations: [
              {
                property: 'opacity',
                duration: 200,
                trigger: 'manual',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    };

    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 100;
    const executor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });
    const mount = executor.prepare(snapshotMessage(snap), {});
    mount.commit();
    mount.dispose();

    const controls = executor.read().animation!;
    observedAlphas.length = 0;
    observedScales.length = 0;
    controls.seek(200);
    expect(observedAlphas).toContain(1);
    expect(observedScales).toContainEqual([2, 2]);

    controls.play();
    expect(controls.isRunning).toBe(true);

    executor.dispose();
  });

  it('Canvas 根镜头 viewBox 支持 visible 与 onEvent（含内置 RetikzEvent 与原生 DOM 事件透传）并在 dispose 清理监听', () => {
    const rafCallbacks: Array<(ts: number) => void> = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: (ts: number) => void) => {
        rafCallbacks.push(callback);
        return rafCallbacks.length;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const observedScales: Array<Array<unknown>> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'scale') {
            return (...args: Array<unknown>) => observedScales.push(args);
          }
          if (key === 'measureText') return () => ({ width: 0 });
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
      });
    });

    const host = document.createElement('canvas');
    host.width = 100;
    host.height = 100;
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    document.body.appendChild(host);

    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const makeCameraSnap = (trigger: 'visible' | { onEvent: string }): SceneRuntimeSnapshot => ({
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [
          {
            property: 'viewBox',
            trigger,
            duration: 200,
            keyframes: [
              { at: 0, value: [0, 0, 50, 50] },
              { at: 1, value: [0, 0, 50, 50] },
            ],
          },
        ],
        primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' }],
      },
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });

    // 1. visible 根镜头触发
    const visibleExecutor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });
    const visibleMount = visibleExecutor.prepare(snapshotMessage(makeCameraSnap('visible')), {});
    visibleMount.commit();
    visibleMount.dispose();
    observedScales.length = 0;
    while (rafCallbacks.length > 0) rafCallbacks.shift()?.(0);
    expect(observedScales).toContainEqual([2, 2]);
    visibleExecutor.dispose();

    // 2. onEvent 根镜头触发（含原生 DOM 自定义事件透传）与 dispose 清理
    const eventExecutor = createBuiltinCanvasRenderer(host, { devicePixelRatio: 1 });
    const eventMount = eventExecutor.prepare(snapshotMessage(makeCameraSnap({ onEvent: 'custom-camera-ping' })), {});
    eventMount.commit();
    eventMount.dispose();
    observedScales.length = 0;
    host.dispatchEvent(new Event('custom-camera-ping'));
    expect(observedScales).toContainEqual([2, 2]);

    eventExecutor.dispose();
    observedScales.length = 0;
    host.dispatchEvent(new Event('custom-camera-ping'));
    expect(observedScales).toEqual([]);
  });
});
