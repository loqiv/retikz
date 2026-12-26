// @vitest-environment jsdom
import type { IRScene } from '@retikz/core';
import { RetikzReconcilerErrorCode, createSceneIdentity } from '@retikz/reconciler';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { HydrationAnimationControls, HydrationContext } from '../../src/_hydration';
import type { SceneRuntimeSnapshot } from '../../src/runtime';
import { createBuiltinRenderer } from '../../src/runtime';
import { getRendererExecutor } from '../../src/runtime/renderer';
import {
  SVG_NAMESPACE,
  animatedScene,
  createCorePair,
  createSession,
  scene,
  snapshotMessage,
} from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('内置渲染器：SVG 与 Canvas 水合生命周期', () => {
  it('SVG handler contributions 按 registration 更新、移除并隔离单 callback failure', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const calls: Array<string> = [];
    const first = vi.fn(() => calls.push('first'));
    const second = vi.fn(() => calls.push('second'));
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const { session } = createSession('svg', host, {
      config: {
        handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: first } } }],
      },
    });
    const node = host.querySelector('[data-retikz-id="node-a"]');
    node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(calls).toEqual(['first']);

    const throwing = vi.fn(() => {
      throw new Error('isolated');
    });
    session.updateConfig({
      handlerContributions: [
        { registration: 1, handlers: { 'node-a': { click: throwing } } },
        { registration: 2, handlers: { 'node-a': { click: second } } },
      ],
    });
    node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'isolated' }));
    expect(calls).toEqual(['first', 'second']);

    session.updateConfig({
      handlerContributions: [{ registration: 2, handlers: { 'node-a': { click: second } } }],
    });
    node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(calls).toEqual(['first', 'second', 'second']);

    session.dispose();
    node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(calls).toEqual(['first', 'second', 'second']);

    vi.unstubAllGlobals();
  });

  it('SVG hydration 在 renderer commit 内先解绑旧 router，再向后序 participant 暴露新 mapping', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const first = vi.fn();
    const second = vi.fn();
    const probe: ReconcilerCommitTarget = {
      prepare: candidate => ({
        commit: () => {
          if (candidate.revision !== 0) {
            host.querySelector('[data-retikz-id="node-a"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }
        },
        rollback: () => undefined,
        dispose: () => undefined,
      }),
      dispose: () => undefined,
    };
    const { session } = createSession('svg', host, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: first } } }] },
      probe,
    });
    session.updateConfig({
      handlerContributions: [{ registration: 2, handlers: { 'node-a': { click: second } } }],
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  it('SVG 与 Canvas hydration 接受同一 semantic owner 发射多个 primitive，并为匿名 occurrence 继承唯一 public id', () => {
    const root = createSceneIdentity(['root']);
    const owner = createSceneIdentity(['owner']);
    const identities = [
      createSceneIdentity(['owner', 'shape']),
      createSceneIdentity(['owner', 'label']),
      createSceneIdentity(['owner', 'anonymous']),
    ];
    const animation = {
      property: 'opacity' as const,
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 300,
      trigger: 'manual' as const,
    };
    const anonymousAnimation = { ...animation, trigger: { onEvent: 'click' } as const };
    const snapshot: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'owner',
            x: 0,
            y: 0,
            width: 20,
            height: 20,
            fill: '#ef4444',
            animations: [animation],
          },
          {
            type: 'rect',
            id: 'owner',
            x: 40,
            y: 0,
            width: 20,
            height: 20,
            fill: '#3b82f6',
            animations: [animation],
          },
          {
            type: 'rect',
            meta: { source: 'anonymous' },
            x: 80,
            y: 0,
            width: 20,
            height: 20,
            fill: '#22c55e',
            animations: [anonymousAnimation],
          },
        ],
      },
      topology: [
        {
          identity: identities[0],
          semanticOwner: owner,
          parent: root,
          primitivePath: ['primitives', 0],
          publicId: 'owner',
        },
        {
          identity: identities[1],
          semanticOwner: owner,
          parent: root,
          primitivePath: ['primitives', 1],
          publicId: 'owner',
        },
        {
          identity: identities[2],
          semanticOwner: owner,
          parent: root,
          primitivePath: ['primitives', 2],
        },
      ],
    };
    const svgHandler = vi.fn();
    let svgAnimation: HydrationAnimationControls | undefined;
    let svgContext: HydrationContext | undefined;
    svgHandler.mockImplementation((_event, context) => {
      svgAnimation = context.animation;
      svgContext = context;
    });
    const svgConfig = {
      handlerContributions: [{ registration: 1, handlers: { owner: { click: svgHandler } } }],
    } as const;

    const svgHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const svgRenderer = createBuiltinRenderer({
      backend: 'svg',
      host: svgHost,
      immutableOptions: { backend: 'svg', idPrefix: 'multi-owner-svg' },
    });
    const svgExecutor = getRendererExecutor(svgRenderer);
    if (svgExecutor === undefined) throw new Error('expected builtin SVG renderer executor');

    const svgMount = svgExecutor.prepare(snapshotMessage(snapshot), svgConfig, 'create');
    svgMount.commit();
    svgMount.dispose();
    const svgAnimations = Array.from(svgHost.querySelectorAll('[data-retikz-anim]'), element => {
      const animationRecord = {
        cancel: vi.fn(),
        play: vi.fn(),
        pause: vi.fn(),
        finish: vi.fn(),
        currentTime: 0 as number | null,
      };
      Object.defineProperty(element, 'getAnimations', { configurable: true, value: () => [animationRecord] });

      return animationRecord;
    });

    expect(svgAnimations).toHaveLength(3);

    svgHost
      .querySelectorAll('rect')
      .item(2)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(svgHandler).toHaveBeenCalledTimes(1);
    expect(svgContext?.meta).toEqual({ source: 'anonymous' });
    expect(svgContext?.geometry?.bounds).toEqual({ x: 0, y: 0, width: 100, height: 20 });

    svgAnimation?.restart();

    expect(svgAnimations.every(item => item.cancel.mock.calls.length === 1 && item.play.mock.calls.length === 1)).toBe(
      true,
    );

    svgAnimation?.seek(150, 'owner');

    expect(svgAnimations.map(item => item.currentTime)).toEqual([150, 150, 150]);

    svgExecutor.dispose();

    const alphaValues: Array<number> = [];
    const requestFrame = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      const alphaStack: Array<number> = [];

      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'save') return () => alphaStack.push(target.globalAlpha);
          if (key === 'restore') return () => (target.globalAlpha = alphaStack.pop() ?? 1);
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
    const canvasHost = document.createElement('canvas');
    canvasHost.width = 100;
    canvasHost.height = 40;
    canvasHost.getBoundingClientRect = () => ({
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
    let canvasAnimation: HydrationAnimationControls | undefined;
    let canvasContext: HydrationContext | undefined;
    const canvasHandler = vi.fn((_event, context) => {
      canvasAnimation = context.animation;
      canvasContext = context;
    });
    const canvasConfig = {
      handlerContributions: [{ registration: 1, handlers: { owner: { click: canvasHandler } } }],
    } as const;
    const canvasRenderer = createBuiltinRenderer({
      backend: 'canvas',
      host: canvasHost,
      immutableOptions: { backend: 'canvas', idPrefix: 'multi-owner-canvas', devicePixelRatio: 1 },
    });
    const canvasExecutor = getRendererExecutor(canvasRenderer);
    if (canvasExecutor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const canvasMount = canvasExecutor.prepare(snapshotMessage(snapshot), canvasConfig, 'create');

    expect(() => canvasMount.commit()).not.toThrow();

    canvasMount.dispose();

    expect(requestFrame).not.toHaveBeenCalled();

    canvasHost.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 90, clientY: 10 }));

    expect(canvasHandler).toHaveBeenCalledTimes(1);
    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(canvasContext?.meta).toEqual({ source: 'anonymous' });
    expect(canvasContext?.geometry?.bounds).toEqual({ x: 0, y: 0, width: 100, height: 20 });

    alphaValues.length = 0;
    canvasAnimation?.restart();

    expect(alphaValues.filter(value => value === 0)).toHaveLength(3);

    alphaValues.length = 0;
    canvasAnimation?.seek(150, 'owner');

    expect(alphaValues.filter(value => Math.abs(value - 0.5) < 0.01)).toHaveLength(3);

    canvasExecutor.dispose();
  });

  it('Canvas 合成 pointerLeave context 按 previous public id 控制 occurrence', () => {
    const root = createSceneIdentity(['root']);
    const identities = ['a', 'b'].map(id => createSceneIdentity([id]));
    const animation = {
      property: 'opacity' as const,
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 300,
      trigger: 'manual' as const,
    };
    const snapshot: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'rect', id: 'a', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444', animations: [animation] },
          { type: 'rect', id: 'b', x: 40, y: 0, width: 20, height: 20, fill: '#3b82f6', animations: [animation] },
        ],
      },
      topology: identities.map((identity, index) => ({
        identity,
        semanticOwner: identity,
        parent: root,
        primitivePath: ['primitives', index],
        publicId: index === 0 ? 'a' : 'b',
      })),
    };
    const fills: Array<Readonly<{ x: number; alpha: number }>> = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1, currentX: 0 };
      const alphaStack: Array<number> = [];

      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'save') return () => alphaStack.push(target.globalAlpha);
          if (key === 'restore') return () => (target.globalAlpha = alphaStack.pop() ?? 1);
          if (key === 'rect') return (x: number) => (state.currentX = x);
          if (key === 'isPointInPath')
            return (x: number, y: number) => x >= state.currentX && x <= state.currentX + 20 && y >= 0 && y <= 20;
          if (key === 'isPointInStroke') return () => false;
          if (key === 'fill')
            return () => {
              if (this.isConnected) fills.push(Object.freeze({ x: state.currentX, alpha: target.globalAlpha }));
            };

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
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
    let leaveA: HydrationAnimationControls | undefined;
    let leaveB: HydrationAnimationControls | undefined;
    const config = {
      handlerContributions: [
        {
          registration: 1,
          handlers: {
            a: { pointerLeave: (_event: Event, context: HydrationContext) => (leaveA = context.animation) },
            b: {
              pointerEnter: () => undefined,
              pointerLeave: (_event: Event, context: HydrationContext) => (leaveB = context.animation),
            },
          },
        },
      ],
    } as const;
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-leave-animation', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(snapshot), config, 'create');
    mount.commit();
    mount.dispose();

    host.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 }));
    host.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 10 }));

    expect(leaveA).toBeDefined();

    fills.length = 0;
    leaveA?.seek(150);

    expect(fills.slice(-2)).toEqual([
      { x: 0, alpha: 0.5 },
      { x: 40, alpha: 1 },
    ]);

    leaveA?.stop();

    host.dispatchEvent(new MouseEvent('pointerleave', { clientX: 120, clientY: 50 }));

    expect(leaveB).toBeDefined();

    fills.length = 0;
    leaveB?.seek(150);

    expect(fills.slice(-2)).toEqual([
      { x: 0, alpha: 1 },
      { x: 40, alpha: 0.5 },
    ]);

    executor.dispose();
  });

  it('SVG 与 Canvas commit 在旧 hydration 解绑前失败时 rollback 不重复绑定 listener', () => {
    const svgHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const svgHandler = vi.fn();
    const svg = createSession('svg', svgHost, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: svgHandler } } }] },
    });
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: () => {
        throw new Error('reject SVG animation commit');
      },
    });

    try {
      expect(() => svg.session.replace(animatedScene('#22c55e', 'manual'))).toThrow();

      svgHost.querySelector('[data-retikz-id="node-a"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(svgHandler).toHaveBeenCalledTimes(1);
    } finally {
      svg.session.dispose();
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }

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
    const canvasHost = document.createElement('canvas');
    canvasHost.width = 200;
    canvasHost.height = 100;
    canvasHost.getBoundingClientRect = () => ({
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
    const canvasHandler = vi.fn();
    const canvas = createSession('canvas', canvasHost, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-b': { click: canvasHandler } } }] },
    });
    vi.stubGlobal('requestAnimationFrame', () => {
      throw new Error('reject Canvas animation commit');
    });
    const autoplayScene: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'node-a',
          position: [0, 0],
          animations: [
            {
              property: 'opacity',
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
              duration: 300,
              trigger: 'load',
            },
          ],
        },
      ],
    };

    expect(() => canvas.session.replace(autoplayScene)).toThrow();

    canvasHost.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 50 }));

    expect(canvasHandler).toHaveBeenCalledTimes(1);

    canvas.session.dispose();
    vi.unstubAllGlobals();
  });

  it('旧 hydration 部分解绑失败后 rollback 重建完整 listener 集合', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const onClick = vi.fn();
    const onDoubleClick = vi.fn();
    const { session } = createSession('svg', host, {
      config: {
        handlerContributions: [
          { registration: 1, handlers: { 'node-a': { click: onClick, doubleClick: onDoubleClick } } },
        ],
      },
    });
    const originalRemove = host.removeEventListener.bind(host);
    let rejectDoubleClickRemoval = true;
    vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'dblclick' && rejectDoubleClickRemoval) {
        rejectDoubleClickRemoval = false;
        throw new Error('old dblclick removal rejected');
      }

      originalRemove(type, listener, options);
    });

    expect(() =>
      session.updateConfig({
        handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: onClick } } }],
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzReconcilerErrorCode.Compile,
        cause: expect.objectContaining({ message: 'old dblclick removal rejected' }),
      }),
    );

    const target = host.querySelector('[data-retikz-id="node-a"]');
    target?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    target?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onDoubleClick).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  it('旧 hydration 连续解绑失败时仍回滚 DOM，并把 session 置为 broken 而非返回残缺 idle', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { session } = createSession('svg', host, {
      config: {
        handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: vi.fn(), doubleClick: vi.fn() } } }],
      },
    });
    const committedMarkup = host.innerHTML;
    const originalRemove = host.removeEventListener.bind(host);
    let rejectedRemovals = 0;
    vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'dblclick' && rejectedRemovals < 2) {
        rejectedRemovals += 1;
        throw new Error(`old dblclick removal rejected ${rejectedRemovals.toString()}`);
      }

      originalRemove(type, listener, options);
    });

    // 同时移除 click 与 doubleClick，并在 rollback 尝试恢复或清理时连续失败
    const originalAdd = host.addEventListener.bind(host);
    vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'click') throw new Error('rollback click re-attach failed');
      originalAdd(type, listener, options);
    });

    expect(() => session.updateConfig({ handlerContributions: [] })).toThrowError(
      expect.objectContaining({ code: RetikzReconcilerErrorCode.Contract }),
    );
    expect(host.innerHTML).toBe(committedMarkup);
    expect(() => session.replace(scene('#3b82f6'))).toThrowError(
      expect.objectContaining({ code: RetikzReconcilerErrorCode.Contract }),
    );
    expect(() => session.dispose()).not.toThrow();
  });

  it('Canvas 旧 hydration 部分解绑失败后 rollback 仅恢复被移除的 listener，不重复绑定残留项', () => {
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
    const pair = createCorePair(scene('#ef4444'), scene('#22c55e'));
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const add = vi.spyOn(host, 'addEventListener');
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-hydration-rollback', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const config = {
      handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: vi.fn(), doubleClick: vi.fn() } } }],
    };
    const mount = executor.prepare(snapshotMessage(pair.current), config, 'create');
    mount.commit();
    mount.dispose();
    add.mockClear();
    const originalRemove = host.removeEventListener.bind(host);
    let rejectDoubleClickRemoval = true;
    vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'dblclick' && rejectDoubleClickRemoval) {
        rejectDoubleClickRemoval = false;
        throw new Error('old Canvas dblclick removal rejected');
      }

      originalRemove(type, listener, options);
    });
    const prepared = executor.prepare(pair.patch, { handlerContributions: [] });

    expect(() => prepared.commit()).toThrow('old Canvas dblclick removal rejected');
    expect(() => prepared.rollback()).not.toThrow();
    // click 在 commit 中已解绑需重挂，dblclick 解绑抛错仍留在 host 上不应重复挂
    expect(add.mock.calls.map(([type]) => type)).toEqual(['click']);

    prepared.dispose();
    executor.dispose();
  });

  it('candidate hydration 增量注册与回滚清理同时失败时保留注册 primary 并在 rollback 清除残留 listener', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const previous = vi.fn();
    const candidateClick = vi.fn();
    const { session } = createSession('svg', host, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: previous } } }] },
    });
    const originalAdd = host.addEventListener.bind(host);
    const originalRemove = host.removeEventListener.bind(host);
    let rejectCandidateRightClick = true;
    let rejectCandidateDoubleClickCleanup = true;
    let candidateSetupFailed = false;
    vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'contextmenu' && rejectCandidateRightClick) {
        rejectCandidateRightClick = false;
        candidateSetupFailed = true;
        throw new Error('candidate contextmenu registration rejected');
      }

      originalAdd(type, listener, options);
    });
    vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'dblclick' && candidateSetupFailed && rejectCandidateDoubleClickCleanup) {
        rejectCandidateDoubleClickCleanup = false;
        throw new Error('candidate dblclick cleanup rejected');
      }

      originalRemove(type, listener, options);
    });

    expect(() =>
      session.updateConfig({
        handlerContributions: [
          {
            registration: 2,
            handlers: { 'node-a': { click: candidateClick, doubleClick: vi.fn(), rightClick: vi.fn() } },
          },
        ],
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzReconcilerErrorCode.Compile,
        cause: expect.objectContaining({ message: 'candidate contextmenu registration rejected' }),
      }),
    );

    host.querySelector('[data-retikz-id="node-a"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(previous).toHaveBeenCalledTimes(1);
    expect(candidateClick).not.toHaveBeenCalled();

    session.dispose();
  });

  it('candidate hydration cleanup 连续失败时仍完成旧 DOM/router 恢复，并把清理失败报告为 rollback failure', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const previous = vi.fn();
    const candidateClick = vi.fn();
    const { session } = createSession('svg', host, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: previous } } }] },
    });
    const committedMarkup = host.innerHTML;
    const originalAdd = host.addEventListener.bind(host);
    const originalRemove = host.removeEventListener.bind(host);
    let candidateSetupFailed = false;
    let rejectedCandidateCleanups = 0;
    vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'contextmenu' && !candidateSetupFailed) {
        candidateSetupFailed = true;
        throw new Error('candidate contextmenu registration rejected');
      }

      originalAdd(type, listener, options);
    });
    vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'dblclick' && candidateSetupFailed && rejectedCandidateCleanups < 2) {
        rejectedCandidateCleanups += 1;
        throw new Error(`candidate dblclick cleanup rejected ${rejectedCandidateCleanups.toString()}`);
      }

      originalRemove(type, listener, options);
    });

    expect(() =>
      session.updateConfig({
        handlerContributions: [
          {
            registration: 2,
            handlers: { 'node-a': { click: candidateClick, doubleClick: vi.fn(), rightClick: vi.fn() } },
          },
        ],
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzReconcilerErrorCode.Contract,
        cause: expect.objectContaining({ message: 'candidate contextmenu registration rejected' }),
        details: { recoveryErrors: [expect.objectContaining({ message: 'candidate dblclick cleanup rejected 2' })] },
      }),
    );
    expect(host.innerHTML).toBe(committedMarkup);

    host.querySelector('[data-retikz-id="node-a"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(previous).toHaveBeenCalledTimes(1);
    expect(candidateClick).not.toHaveBeenCalled();
    expect(() => session.dispose()).not.toThrow();
  });

  it('candidate hydration cleanup 三次失败后由公开 Session dispose 重试残留 listener', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const previous = vi.fn();
    const candidateClick = vi.fn();
    const { session } = createSession('svg', host, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: previous } } }] },
    });
    const originalAdd = host.addEventListener.bind(host);
    const originalRemove = host.removeEventListener.bind(host);
    let candidateSetupFailed = false;
    let rejectedCandidateCleanups = 0;
    vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'contextmenu' && !candidateSetupFailed) {
        candidateSetupFailed = true;
        throw new Error('candidate contextmenu registration rejected');
      }

      originalAdd(type, listener, options);
    });
    vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'dblclick' && candidateSetupFailed && rejectedCandidateCleanups < 3) {
        rejectedCandidateCleanups += 1;
        throw new Error(`candidate dblclick cleanup rejected ${rejectedCandidateCleanups.toString()}`);
      }

      originalRemove(type, listener, options);
    });

    expect(() =>
      session.updateConfig({
        handlerContributions: [
          {
            registration: 2,
            handlers: { 'node-a': { click: candidateClick, doubleClick: vi.fn(), rightClick: vi.fn() } },
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: RetikzReconcilerErrorCode.Contract }));

    expect(() => session.dispose()).not.toThrow();

    host.querySelector('[data-retikz-id="node-a"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(previous).not.toHaveBeenCalled();
    expect(candidateClick).not.toHaveBeenCalled();
    expect(rejectedCandidateCleanups).toBe(3);
  });

  it('SVG 与 Canvas 纯更新同事件集回调不重绑 DOM 监听，且保留悬停态不重复触发 pointerEnter', () => {
    const svgHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const onEnter1 = vi.fn();
    const onEnter2 = vi.fn();
    const addSpy = vi.spyOn(svgHost, 'addEventListener');
    const removeSpy = vi.spyOn(svgHost, 'removeEventListener');
    const svgSession = createSession('svg', svgHost, {
      config: { handlerContributions: [{ registration: 1, handlers: { 'node-a': { pointerEnter: onEnter1 } } }] },
    });

    const node = svgHost.querySelector('[data-retikz-id="node-a"]')!;
    node.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    expect(onEnter1).toHaveBeenCalledTimes(1);

    addSpy.mockClear();
    removeSpy.mockClear();
    svgSession.session.updateConfig({
      handlerContributions: [{ registration: 1, handlers: { 'node-a': { pointerEnter: onEnter2 } } }],
    });

    expect(addSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();

    node.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    expect(onEnter2).not.toHaveBeenCalled();

    svgSession.session.dispose();
  });

  it('SVG renderer dispose 在 hydration 失败后仍释放动画并允许重试 listener cleanup', () => {
    const snapshot = createCorePair(scene('#ef4444'), animatedScene('#22c55e', { onEvent: 'click' })).next;
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const cancel = vi.fn();
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'running' }),
    });

    try {
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-dispose-failure' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(
        snapshotMessage(snapshot),
        { handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: vi.fn() } } }] },
        'create',
      );
      mount.commit();
      mount.dispose();
      host.querySelector('[data-retikz-id="node-a"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const originalRemove = host.removeEventListener.bind(host);
      let rejectRemoval = true;
      const remove = vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
        if (type === 'click' && rejectRemoval) {
          rejectRemoval = false;
          throw new Error('final hydration cleanup rejected');
        }

        originalRemove(type, listener, options);
      });

      expect(() => executor.dispose()).toThrow('final hydration cleanup rejected');
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(() => executor.dispose()).not.toThrow();
      expect(remove.mock.calls.filter(([type]) => type === 'click')).toHaveLength(2);
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });
});
