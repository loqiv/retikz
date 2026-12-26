// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createBuiltinCanvasRenderer } from '../../src/runtime/canvas';
import { animatedScene, createCorePair, createSession, scene, snapshotMessage } from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('内置 Canvas 渲染器：可见性与事件触发器', () => {
  it('Canvas visibility cleanup 失败后回调失活且只重试失败项', () => {
    const snapshot = createCorePair(scene('#ef4444'), animatedScene('#22c55e', 'visible')).next;
    let frameSequence = 0;
    const pendingFrames = new Map<number, FrameRequestCallback>();
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      const frame = ++frameSequence;
      pendingFrames.set(frame, callback);
      return frame;
    });
    const cancelFrame = vi.fn();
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
    const originalRemove = window.removeEventListener.bind(window);
    let rejectScrollRemoval = true;
    const remove = vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'scroll' && rejectScrollRemoval) {
        rejectScrollRemoval = false;
        throw new Error('scroll cleanup rejected');
      }

      originalRemove(type, listener, options);
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        idPrefix: 'canvas-visibility-dispose',
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(snapshot), {});
      mount.commit();
      mount.dispose();
      const getBoundingClientRect = vi.spyOn(host, 'getBoundingClientRect');

      expect(() => executor.dispose()).toThrow('scroll cleanup rejected');
      expect(remove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
      expect(cancelFrame).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new Event('scroll'));

      for (const callback of pendingFrames.values()) callback(0);

      expect(getBoundingClientRect).not.toHaveBeenCalled();

      expect(() => executor.dispose()).not.toThrow();
      expect(() => executor.dispose()).not.toThrow();
      expect(remove.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(2);
      expect(remove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
      expect(cancelFrame).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas visibility rAF 注册同步 dispose 后立即取消并保留失败 frame 重试', () => {
    const snapshot = createCorePair(scene('#ef4444'), animatedScene('#22c55e', 'visible')).next;
    let frameSequence = 0;
    let reenterOnRequest = false;
    let reentrantFrame: number | undefined;
    let rejectReentrantCleanup = true;
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const pendingFrames = new Map<number, FrameRequestCallback>();
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      const frame = ++frameSequence;
      pendingFrames.set(frame, callback);
      if (reenterOnRequest) {
        reenterOnRequest = false;
        reentrantFrame = frame;
        controlsRef.current?.dispose();
      }

      return frame;
    });
    const cancelFrame = vi.fn((frame: number) => {
      if (frame === reentrantFrame && rejectReentrantCleanup) {
        rejectReentrantCleanup = false;
        throw new Error('reentrant visibility frame cleanup rejected');
      }

      pendingFrames.delete(frame);
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    let scheduleVisibility: EventListener | undefined;
    const originalAdd = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'scroll' && typeof listener === 'function') scheduleVisibility = listener;
      originalAdd(type, listener, options);
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        idPrefix: 'canvas-visibility-register-reentry',
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(snapshot), {});
      mount.commit();
      mount.dispose();
      const controls = executor.read().animation;
      controlsRef.current = controls;
      const initialFrame = requestFrame.mock.results[0]?.value;
      if (initialFrame === undefined) throw new Error('expected initial visibility frame');

      const initialCallback = pendingFrames.get(initialFrame);
      if (initialCallback === undefined) throw new Error('expected initial visibility callback');

      pendingFrames.delete(initialFrame);
      initialCallback(0);
      reenterOnRequest = true;
      if (scheduleVisibility === undefined) throw new Error('expected Canvas visibility schedule listener');

      expect(() => scheduleVisibility?.(new Event('scroll'))).toThrow('reentrant visibility frame cleanup rejected');

      expect(reentrantFrame).toBeDefined();
      expect(pendingFrames.size).toBe(1);
      expect(() => controls?.dispose()).not.toThrow();
      expect(pendingFrames.size).toBe(0);
      expect(cancelFrame.mock.calls.some(([frame]) => frame === reentrantFrame)).toBe(true);
      expect(() => executor.dispose()).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas visibility rAF 同步执行 callback 后不回写已消费 frame', () => {
    const snapshot = createCorePair(scene('#ef4444'), animatedScene('#22c55e', 'visible')).next;
    let frameSequence = 0;
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      callback(0);
      return ++frameSequence;
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key === 'measureText' ? () => ({ width: 0 }) : (Reflect.get(target, key) ?? vi.fn())),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, {
        idPrefix: 'canvas-visibility-sync-frame',
        devicePixelRatio: 1,
      });

      const mount = executor.prepare(snapshotMessage(snapshot), {});
      mount.commit();
      mount.dispose();

      expect(requestFrame).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new Event('scroll'));

      expect(requestFrame).toHaveBeenCalledTimes(2);

      executor.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas visibility setup 与 cleanup 连续失败时保留 setup primary 到 renderer dispose', () => {
    const snapshot = createCorePair(scene('#ef4444'), animatedScene('#22c55e', 'visible')).next;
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
    const originalAdd = window.addEventListener.bind(window);
    const originalRemove = window.removeEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'resize') throw new Error('visibility setup rejected');
      originalAdd(type, listener, options);
    });
    let cleanupRejects = 4;
    const remove = vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'scroll' && cleanupRejects > 0) {
        cleanupRejects -= 1;
        throw new Error(`visibility cleanup rejected ${String(4 - cleanupRejects)}`);
      }

      originalRemove(type, listener, options);
    });

    try {
      const host = document.createElement('canvas');
      const executor = createBuiltinCanvasRenderer(host, { idPrefix: 'canvas-visibility-setup', devicePixelRatio: 1 });

      const mount = executor.prepare(snapshotMessage(snapshot), {});

      expect(() => mount.commit()).toThrow('visibility setup rejected');
      expect(() => mount.rollback()).toThrow('visibility cleanup rejected 3');
      expect(() => mount.dispose()).toThrow('visibility cleanup rejected 4');
      expect(() => executor.dispose()).not.toThrow();
      expect(remove.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Canvas visibility listener 注册中途失败时清理已注册 listener', () => {
    const pair = createCorePair(animatedScene('#ef4444', 'visible'), animatedScene('#22c55e', 'visible'));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => (key in target ? Reflect.get(target, key) : vi.fn()),
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const originalAdd = window.addEventListener.bind(window);
    const add = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'resize') throw new Error('resize listener rejected');
      originalAdd(type, listener, options);
    });
    const remove = vi.spyOn(window, 'removeEventListener');
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const executor = createBuiltinCanvasRenderer(host, { idPrefix: 'canvas-visibility-cleanup', devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(pair.current), {});

    expect(() => mount.commit()).toThrow('resize listener rejected');
    expect(add).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function), true);

    mount.rollback();
    mount.dispose();
    executor.dispose();
  });

  it('Canvas onEvent animation 使用 per-id registry 激活 non-autoplay track', () => {
    const requestFrame = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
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
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    document.body.appendChild(host);
    const { session } = createSession('canvas', host, {
      ir: animatedScene('#ef4444', { onEvent: 'click' }),
    });

    expect(requestFrame).not.toHaveBeenCalled();

    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 50 }));

    expect(requestFrame).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  it('Canvas visible animation 只在进入视口后激活 per-id non-autoplay track', () => {
    const frames: Array<FrameRequestCallback> = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const globalAlphaValues: Array<number> = [];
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
          if (key === 'globalAlpha' && typeof value === 'number') globalAlphaValues.push(value);
          return Reflect.set(target, key, value);
        },
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    document.body.appendChild(host);
    const { session } = createSession('canvas', host, { ir: animatedScene('#ef4444', 'visible') });

    expect(frames).toHaveLength(1);

    globalAlphaValues.length = 0;
    frames[0](0);

    expect(globalAlphaValues).toContain(0);

    session.dispose();
  });

  it('F-05：visible 动画触发后调用 stop()，后续无关提交重建监听不得二次触发', () => {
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
          if (key === 'isPointInPath') return () => true;
          if (key === 'isPointInStroke') return () => false;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key in target) return Reflect.get(target, key);
          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });

    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    host.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    document.body.appendChild(host);

    let stopFn: (() => void) | undefined;
    const ir = animatedScene('#ef4444', 'visible');
    const { handle, session } = createSession('canvas', host, {
      ir,
      config: {
        handlerContributions: [
          {
            registration: 0,
            handlers: {
              'node-a': {
                click: (_event, ctx) => {
                  stopFn = () => ctx.animation.stop();
                },
              },
            },
          },
        ],
      },
    });

    // 首次进入视口触发动画
    frames.shift()?.(0);
    expect(handle.read().animation?.isRunning).toBe(true);

    // 停止动画
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 50 }));
    expect(stopFn).toBeDefined();
    stopFn!();
    expect(handle.read().animation?.isRunning).toBe(false);

    // 触发无关回调更新并排空重新注册的 visibility rAF：不得再次启动已消费的 visible 动画
    frames.length = 0;
    session.updateConfig({
      handlerContributions: [
        {
          registration: 1,
          handlers: {
            'node-a': {
              click: () => undefined,
            },
          },
        },
      ],
    });
    while (frames.length > 0) frames.shift()?.(10);
    expect(handle.read().animation?.isRunning).toBe(false);

    session.dispose();
  });
});
