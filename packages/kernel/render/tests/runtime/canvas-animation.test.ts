// @vitest-environment jsdom
import type { ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { SceneCommit } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { HydrationAnimationControls } from '../../src/_hydration';
import type { SceneRuntimeSnapshot } from '../../src/runtime';
import { createBuiltinRenderer } from '../../src/runtime';
import { getRendererExecutor } from '../../src/runtime/renderer';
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
      const renderer = createBuiltinRenderer({
        backend: 'canvas',
        host,
        immutableOptions: { backend: 'canvas', idPrefix: 'canvas-dispose-failure', devicePixelRatio: 1 },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

      const mount = executor.prepare(snapshotMessage(snapshot), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-dispose-reentry', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(snapshot), {}, 'create');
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
      const renderer = createBuiltinRenderer({
        backend: 'canvas',
        host,
        immutableOptions: { backend: 'canvas', idPrefix: 'canvas-clock-replace-reentry', devicePixelRatio: 1 },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

      const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-candidate-cleanup', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-suspend-rollback', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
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
      const renderer = createBuiltinRenderer({
        backend: 'canvas',
        host,
        immutableOptions: { backend: 'canvas', idPrefix: 'canvas-resume-register-reentry', devicePixelRatio: 1 },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

      const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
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
      const renderer = createBuiltinRenderer({
        backend: 'canvas',
        host,
        immutableOptions: { backend: 'canvas', idPrefix: 'canvas-coarse-pause-failure', devicePixelRatio: 1 },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

      const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
      const renderer = createBuiltinRenderer({
        backend: 'canvas',
        host,
        immutableOptions: { backend: 'canvas', idPrefix: 'canvas-clock-pause-rollback', devicePixelRatio: 1 },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

      const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-clock-recovery', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'root-animation-test', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), config, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'clock', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer)!;
    const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'animation-test', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-anonymous-animation', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-animation-envelope', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-ended-autoplay', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-visible-rebind', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-candidate-clock', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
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
});
