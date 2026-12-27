// @vitest-environment jsdom
import type { IRScene } from '@retikz/core';
import { RetikzReconcilerErrorCode, createSceneIdentity } from '@retikz/reconciler';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SceneRuntimeSnapshot } from '../../src';
import type { HydrationAnimationControls, HydrationContext } from '../../src/_hydration';
import { createCanvasRenderer } from '../../src/canvas/runtime';
import { createSvgRenderer } from '../../src/svg/runtime';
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
    const svgExecutor = createSvgRenderer(svgHost, { idPrefix: 'multi-owner-svg' });

    const svgMount = svgExecutor.prepare(snapshotMessage(snapshot), svgConfig);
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
    const canvasExecutor = createCanvasRenderer(canvasHost, {
      devicePixelRatio: 1,
    });

    const canvasMount = canvasExecutor.prepare(snapshotMessage(snapshot), canvasConfig);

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
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const mount = executor.prepare(snapshotMessage(snapshot), config);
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
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });

    const config = {
      handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: vi.fn(), doubleClick: vi.fn() } } }],
    };
    const mount = executor.prepare(snapshotMessage(pair.current), config);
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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-dispose-failure' });

      const mount = executor.prepare(snapshotMessage(snapshot), {
        handlerContributions: [{ registration: 1, handlers: { 'node-a': { click: vi.fn() } } }],
      });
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

  it('F-13：SVG 合成 pointerLeave 的 context.element 保持指向旧元素，且变换包装层解包为真实 data-retikz-id 元素', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    let enterElementA: Element | null = null;
    let leaveElementA: Element | null = null;
    let leaveIdA: string | undefined;
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: () => ({ playState: 'paused', currentTime: 0, play: vi.fn(), pause: vi.fn(), cancel: vi.fn() }),
    });

    try {
      const { session } = createSession('svg', host, {
        ir: {
          version: 1,
          type: 'scene',
          children: [
            {
              type: 'node',
              id: 'a',
              position: [0, 0],
              text: 'A',
              animations: [
                {
                  property: 'rotate',
                  duration: 200,
                  trigger: 'manual',
                  keyframes: [
                    { at: 0, value: 0 },
                    { at: 1, value: 45 },
                  ],
                },
              ],
            },
            { type: 'node', id: 'b', position: [80, 0], text: 'B' },
          ],
        },
        config: {
          handlerContributions: [
            {
              registration: 0,
              handlers: {
                a: {
                  pointerEnter: (_e, ctx) => {
                    enterElementA = ctx.element;
                  },
                  pointerLeave: (_e, ctx) => {
                    leaveIdA = ctx.id;
                    leaveElementA = ctx.element;
                  },
                },
                b: { pointerEnter: () => undefined },
              },
            },
          ],
        },
      });

      const elA = host.querySelector('[data-retikz-id="a"]')!;
      const elB = host.querySelector('[data-retikz-id="b"]')!;
      elA.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
      expect(enterElementA).toBe(elA);

      elB.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
      expect(leaveIdA).toBe('a');
      expect(leaveElementA).toBe(elA);

      session.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('D-02：SVG 两个共享相同 publicId 的旋转动画 occurrence 各自绑定独立点击触发宿主', () => {
    const root = createSceneIdentity(['root']);
    const id1 = createSceneIdentity(['dup-1']);
    const id2 = createSceneIdentity(['dup-2']);
    const makeDup = (x: number) => ({
      type: 'rect' as const,
      id: 'dup',
      x,
      y: 0,
      width: 20,
      height: 20,
      fill: '#ef4444',
      animations: [
        {
          property: 'rotate' as const,
          duration: 200,
          trigger: { onEvent: 'click' } as const,
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 90 },
          ],
        },
      ],
    });
    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [makeDup(0), makeDup(50)],
      },
      topology: [
        { identity: id1, semanticOwner: id1, parent: root, primitivePath: ['primitives', 0], publicId: 'dup' },
        { identity: id2, semanticOwner: id2, parent: root, primitivePath: ['primitives', 1], publicId: 'dup' },
      ],
    };

    const animatedTargets: Array<Element> = [];
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: Element) {
        animatedTargets.push(this);
        return { playState: 'running', currentTime: 0, play: vi.fn(), pause: vi.fn(), cancel: vi.fn() };
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const executor = createSvgRenderer(host, { idPrefix: 'd02' });
      const mount = executor.prepare(snapshotMessage(snap), {});
      mount.commit();
      mount.dispose();

      const rects = host.querySelectorAll('rect[data-retikz-id="dup"]');
      const wrappers = host.querySelectorAll('g[data-retikz-anim]');
      expect(rects).toHaveLength(2);
      expect(wrappers).toHaveLength(2);

      // 点击第二个 rect 应只触发第二个 wrapper，不串扰到第一个
      rects[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(animatedTargets).toEqual([wrappers[1]]);

      rects[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(animatedTargets).toEqual([wrappers[1], wrappers[0]]);

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('D-03：跨 semanticOwner 的匿名子图元在具名组内继承 publicId，SVG 与 Canvas 均可命中触发并驱动动画', () => {
    const root = createSceneIdentity(['root']);
    const groupId = createSceneIdentity(['grp']);
    const childId = createSceneIdentity(['grp', 'anon-child']);
    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 60, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'group',
            id: 'grp',
            children: [
              {
                type: 'rect',
                x: 0,
                y: 0,
                width: 40,
                height: 30,
                fill: '#22c55e',
                animations: [
                  {
                    property: 'opacity',
                    duration: 200,
                    trigger: { onEvent: 'click' },
                    keyframes: [
                      { at: 0, value: 0 },
                      { at: 1, value: 1 },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      topology: [
        { identity: groupId, semanticOwner: groupId, parent: root, primitivePath: ['primitives', 0], publicId: 'grp' },
        {
          identity: childId,
          semanticOwner: childId,
          parent: groupId,
          primitivePath: ['primitives', 0, 'children', 0],
        },
      ],
    };

    // SVG 侧
    const svgClick = vi.fn();
    const svgHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const svgExecutor = createSvgRenderer(svgHost, { idPrefix: 'd03-svg' });
    const svgMount = svgExecutor.prepare(snapshotMessage(snap), {
      handlerContributions: [{ registration: 0, handlers: { grp: { click: svgClick } } }],
    });
    svgMount.commit();
    svgMount.dispose();
    svgHost.querySelector('rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(svgClick).toHaveBeenCalledTimes(1);
    svgExecutor.dispose();

    // Canvas 侧
    const requestFrame = vi.fn(() => 1);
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
    const canvasClick = vi.fn();
    const canvasHost = document.createElement('canvas');
    canvasHost.width = 60;
    canvasHost.height = 40;
    canvasHost.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 60,
      height: 40,
      right: 60,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const canvasExecutor = createCanvasRenderer(canvasHost, { devicePixelRatio: 1 });
    const canvasMount = canvasExecutor.prepare(snapshotMessage(snap), {
      handlerContributions: [{ registration: 0, handlers: { grp: { click: canvasClick } } }],
    });
    canvasMount.commit();
    canvasMount.dispose();
    canvasHost.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 15 }));
    expect(canvasClick).toHaveBeenCalledTimes(1);
    expect(requestFrame).toHaveBeenCalledTimes(1);
    canvasExecutor.dispose();
  });

  it('D-05：Canvas snapshotAt 截帧与实时动画命中测试均遵循动画平移后的实际显示几何', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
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
            animations: [
              {
                property: 'translateX',
                duration: 200,
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 50 },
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

    // 追踪 CTM translate 偏移并在 isPointInPath 中使用平移后路径区域
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      let tx = 0;
      const txStack: Array<number> = [];
      let pathRect = { x: 0, y: 0, w: 0, h: 0 };
      const state = { canvas: this, globalAlpha: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'save') return () => txStack.push(tx);
          if (key === 'restore') return () => (tx = txStack.pop() ?? 0);
          if (key === 'setTransform') return () => (tx = 0);
          if (key === 'translate') return (dx: number) => (tx += dx);
          if (key === 'rect')
            return (x: number, y: number, w: number, h: number) => {
              pathRect = { x: x + tx, y, w, h };
            };
          if (key === 'isPointInPath')
            return (x: number, y: number) =>
              x >= pathRect.x && x <= pathRect.x + pathRect.w && y >= pathRect.y && y <= pathRect.y + pathRect.h;
          if (key === 'isPointInStroke') return () => false;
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
    const onClick = vi.fn();
    const executor = createCanvasRenderer(host, { devicePixelRatio: 1 });
    const mount = executor.prepare(snapshotMessage(snap), {
      animation: { snapshotAt: 200 },
      handlerContributions: [{ registration: 0, handlers: { box: { click: onClick } } }],
    });
    mount.commit();
    mount.dispose();

    // 原始位置 (10, 10) 未命中，平移 50 后的 (60, 10) 命中
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    expect(onClick).not.toHaveBeenCalled();

    host.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 60, clientY: 10 }));
    expect(onClick).toHaveBeenCalledTimes(1);

    executor.dispose();
  });

  it('F-14：Canvas 空补丁纯回调更新直接复用既有 CanvasHitCache，不重复克隆命中场景', async () => {
    const { CanvasHydrationBinding } = await import('../../src/canvas/runtime/hydration');
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const sharedScene: SceneRuntimeSnapshot['scene'] = {
      layout: { x: 0, y: 0, width: 40, height: 40 },
      resources: { paints: [], clips: [] },
      animations: [],
      primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' }],
    };
    const makeSnap = (revision: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: sharedScene,
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });
    const host = document.createElement('canvas');

    const first = CanvasHydrationBinding.create({
      host,
      snapshot: makeSnap(0),
      config: { handlerContributions: [{ registration: 0, handlers: { box: { click: vi.fn() } } }] },
      animation: undefined,
      previousHitCache: undefined,
      canReuseHitCache: false,
    });
    expect(first.hitCache).toBeDefined();

    // 新 revision 的空补丁 snapshot 对象不同，但 canReuseHitCache=true 时必须复用同一 hitCache 实例
    const second = CanvasHydrationBinding.create({
      host,
      snapshot: makeSnap(1),
      config: { handlerContributions: [{ registration: 1, handlers: { box: { click: vi.fn() } } }] },
      animation: undefined,
      previousHitCache: first.hitCache,
      canReuseHitCache: true,
    });
    expect(second.hitCache).toBe(first.hitCache);
  });

  it('SVG 实体级增量补丁（插入、改 id、移动、删除与回滚）保持公共 data-retikz-id 索引与水合回调同步', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const root = createSceneIdentity(['root']);
    const idA = createSceneIdentity(['a']);
    const idB = createSceneIdentity(['b']);
    const idC = createSceneIdentity(['c']);
    const rectA = { type: 'rect' as const, id: 'a', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' };
    const rectB = { type: 'rect' as const, id: 'b', x: 30, y: 0, width: 20, height: 20, fill: '#3b82f6' };
    const rectB2 = { type: 'rect' as const, id: 'b2', x: 30, y: 0, width: 20, height: 20, fill: '#3b82f6' };
    const rectC = { type: 'rect' as const, id: 'c', x: 60, y: 0, width: 20, height: 20, fill: '#22c55e' };
    const initial: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [rectA, rectB],
      },
      topology: [
        { identity: idA, semanticOwner: idA, parent: root, primitivePath: ['primitives', 0], publicId: 'a' },
        { identity: idB, semanticOwner: idB, parent: root, primitivePath: ['primitives', 1], publicId: 'b' },
      ],
    };
    const clicks: Array<{ id: string; dataId: string | null }> = [];
    const config = {
      handlerContributions: [
        {
          registration: 0,
          handlers: Object.fromEntries(
            ['a', 'b', 'b2', 'c'].map(id => [
              id,
              {
                click: (_event: Event, ctx: HydrationContext) => {
                  clicks.push({ id, dataId: ctx.element?.getAttribute('data-retikz-id') ?? null });
                },
              },
            ]),
          ),
        },
      ],
    };

    const executor = createSvgRenderer(host, { idPrefix: 'public-id-patch' });
    const mount = executor.prepare(snapshotMessage(initial), config);
    mount.commit();
    mount.dispose();

    const patch = {
      kind: 'patch' as const,
      baseRevision: 0,
      revision: 1,
      patches: [
        { kind: 'remove' as const, identity: idA },
        { kind: 'update' as const, identity: idB, semanticOwner: idB, primitive: rectB2 },
        {
          kind: 'insert' as const,
          parent: root,
          before: idB,
          subtree: {
            primitive: rectC,
            identities: [{ identity: idC, semanticOwner: idC }],
          },
        },
      ],
    };

    // 先验证提交后回滚可恢复旧索引与回调命中
    const rolled = executor.prepare(patch, config);
    rolled.commit();
    expect(host.querySelector('[data-retikz-id="a"]')).toBeNull();
    expect(host.querySelector('[data-retikz-id="c"]')).not.toBeNull();
    expect(host.querySelector('[data-retikz-id="b2"]')).not.toBeNull();
    rolled.rollback();
    rolled.dispose();

    host.querySelector('[data-retikz-id="a"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    host.querySelector('[data-retikz-id="b"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicks).toEqual([
      { id: 'a', dataId: 'a' },
      { id: 'b', dataId: 'b' },
    ]);

    // 正式提交增量 patch：验证 c / b2 均正确同步到公共索引并可命中
    clicks.length = 0;
    const committed = executor.prepare(patch, config);
    committed.commit();
    committed.dispose();

    host.querySelector('[data-retikz-id="c"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    host.querySelector('[data-retikz-id="b2"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicks).toEqual([
      { id: 'c', dataId: 'c' },
      { id: 'b2', dataId: 'b2' },
    ]);

    executor.dispose();
  });

  it('SVG 带回调纯属性快路径零监听重建、零拓扑扫描，且匿名子图元跨组移动与父组改 id 后动态继承新宿主', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const root = createSceneIdentity(['root']);
    const idG1 = createSceneIdentity(['g1']);
    const idG2 = createSceneIdentity(['g2']);
    const idChild = createSceneIdentity(['g1', 'child']);
    const childRect = { type: 'rect' as const, x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' };
    const initial: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'group', id: 'g1', children: [childRect] },
          { type: 'group', id: 'g2', children: [] },
        ],
      },
      topology: [
        { identity: idG1, semanticOwner: idG1, parent: root, primitivePath: ['primitives', 0], publicId: 'g1' },
        { identity: idChild, semanticOwner: idChild, parent: idG1, primitivePath: ['primitives', 0, 'children', 0] },
        { identity: idG2, semanticOwner: idG2, parent: root, primitivePath: ['primitives', 1], publicId: 'g2' },
      ],
    };

    const hits: Array<{ id: string; fill: string | undefined }> = [];
    const config = {
      handlerContributions: [
        {
          registration: 0,
          handlers: Object.fromEntries(
            ['g1', 'g2', 'g3'].map(id => [
              id,
              {
                click: (_event: Event, ctx: HydrationContext) => {
                  const rect = host.querySelector('rect');
                  hits.push({ id, fill: rect?.getAttribute('fill') ?? undefined });
                  expect(ctx.scene?.layout.width).toBe(100);
                },
              },
            ]),
          ),
        },
      ],
    };

    const executor = createSvgRenderer(host, { idPrefix: 'svg-lazy-hydration' });
    const mount = executor.prepare(snapshotMessage(initial), config);
    mount.commit();
    mount.dispose();

    const addSpy = vi.spyOn(host, 'addEventListener');
    const removeSpy = vi.spyOn(host, 'removeEventListener');

    // 1. 纯属性快路径：仅修改匿名子节点 fill，不重挂 DOM 监听，且父组继承命中仍准确
    const colorPatch = {
      kind: 'patch' as const,
      baseRevision: 0,
      revision: 1,
      patches: [
        {
          kind: 'update' as const,
          identity: idChild,
          semanticOwner: idChild,
          primitive: { ...childRect, fill: '#22c55e' },
        },
      ],
    };
    const pureUpdate = executor.prepare(colorPatch, config);
    pureUpdate.commit();
    pureUpdate.dispose();
    expect(addSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();

    host.querySelector('rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(hits).toEqual([{ id: 'g1', fill: '#22c55e' }]);

    // 2. 匿名子节点从 g1 移动到 g2，同时 g2 改名为 g3：无需级联重写子图元索引，点击即命中 g3
    hits.length = 0;
    const moveAndRenamePatch = {
      kind: 'patch' as const,
      baseRevision: 1,
      revision: 2,
      patches: [
        { kind: 'move' as const, identity: idChild, parent: idG2 },
        {
          kind: 'update' as const,
          identity: idG2,
          semanticOwner: idG2,
          primitive: { type: 'group' as const, id: 'g3' },
        },
      ],
    };
    const moved = executor.prepare(moveAndRenamePatch, config);
    moved.commit();
    host.querySelector('rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(hits).toEqual([{ id: 'g3', fill: '#22c55e' }]);

    // 回滚后应立即恢复命中 g1
    hits.length = 0;
    moved.rollback();
    moved.dispose();
    host.querySelector('rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(hits).toEqual([{ id: 'g1', fill: '#22c55e' }]);

    executor.dispose();
  });

  it('Canvas 水合绑定提交期惰性构建 hitCache，首次 locate 前不遍历 topology 也不克隆 hitScene', async () => {
    const { CanvasHydrationBinding } = await import('../../src/canvas/runtime/hydration');
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    let topologyReads = 0;
    const rawTopology: SceneRuntimeSnapshot['topology'] = [
      { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
    ];
    const trackedTopology = new Proxy(rawTopology, {
      get(target, prop, receiver) {
        if (prop === Symbol.iterator || prop === 'map' || prop === 'forEach') topologyReads += 1;
        return Reflect.get(target, prop, receiver);
      },
    });
    const snapshot: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 40, height: 40, fill: '#ef4444' }],
      },
      topology: trackedTopology,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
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
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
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

    const { binding, hitCache } = CanvasHydrationBinding.create({
      host,
      snapshot,
      config: { handlerContributions: [{ registration: 0, handlers: { box: { click: vi.fn() } } }] },
      animation: undefined,
      previousHitCache: undefined,
    });

    expect(binding).toBeDefined();
    expect(hitCache).toBeDefined();
    // 提交建绑定阶段零 topology 遍历、零 hitScene 克隆
    expect(topologyReads).toBe(0);

    // 首次 locate 触发惰性构建并缓存，二次 locate 复用缓存不再重扫 topology
    const clickEvent = new MouseEvent('click', { clientX: 20, clientY: 20 });
    const hit1 = binding!.locate(clickEvent);
    expect(hit1).toMatchObject({ publicId: 'box' });
    const readsAfterFirstLocate = topologyReads;
    expect(readsAfterFirstLocate).toBeGreaterThan(0);

    const hit2 = binding!.locate(clickEvent);
    expect(hit2).toMatchObject({ publicId: 'box' });
    expect(topologyReads).toBe(readsAfterFirstLocate);

    // 首次读取 geometry 才惰性构建路径表并缓存
    const ctx = binding!.buildContext(clickEvent, 'box');
    expect(ctx.geometry?.bounds).toEqual({ x: 0, y: 0, width: 40, height: 40 });
    const readsAfterGeometry = topologyReads;
    expect(binding!.buildContext(clickEvent, 'box').geometry?.bounds).toEqual({ x: 0, y: 0, width: 40, height: 40 });
    expect(topologyReads).toBe(readsAfterGeometry);
  });

  it('动画 Canvas 场景的水合直接共享动画单趟 CanvasSceneIndex，命中测试零二次场景克隆与拓扑遍历', async () => {
    const { createCanvasAnimation } = await import('../../src/canvas/runtime/animation');
    const { CanvasHydrationBinding } = await import('../../src/canvas/runtime/hydration');
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    let topologyReads = 0;
    const rawTopology: SceneRuntimeSnapshot['topology'] = [
      { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
    ];
    const trackedTopology = new Proxy(rawTopology, {
      get(target, prop, receiver) {
        if (prop === Symbol.iterator || prop === 'map' || prop === 'forEach') topologyReads += 1;
        return Reflect.get(target, prop, receiver);
      },
    });
    const snapshot: SceneRuntimeSnapshot = {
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
            width: 40,
            height: 40,
            fill: '#ef4444',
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
            ],
          },
        ],
      },
      topology: trackedTopology,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const state = { canvas: this, globalAlpha: 1 };
      return new Proxy(state as unknown as CanvasRenderingContext2D, {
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
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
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

    const animation = createCanvasAnimation({
      host,
      snapshot,
      animation: undefined,
      getImage: () => null,
    });
    expect(animation).toBeDefined();
    const readsAfterAnimationBuild = topologyReads;

    // 构造水合绑定（含 onEvent 轨道合并）与首次 locate 均直接复用 animation.sceneIndex，零额外拓扑遍历
    const { binding, hitCache } = CanvasHydrationBinding.create({
      host,
      snapshot,
      config: { handlerContributions: [] },
      animation,
      previousHitCache: undefined,
    });
    expect(binding).toBeDefined();
    expect(hitCache?.getOrCreateSceneIndex()).toBe(animation!.sceneIndex);
    expect(topologyReads).toBe(readsAfterAnimationBuild);

    const clickEvent = new MouseEvent('click', { clientX: 20, clientY: 20 });
    expect(binding!.locate(clickEvent)).toMatchObject({ publicId: 'box' });
    expect(topologyReads).toBe(readsAfterAnimationBuild);

    animation!.dispose();
  });

  it('SVG 纯水合回调更新保留既有元素的 stopped 动画记录，更新后 play() 仍可恢复播放', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'box',
          position: [20, 20],
          style: { fill: '#ef4444' },
          animations: [
            {
              property: 'opacity',
              duration: 300,
              keyframes: [
                { at: 0, value: 0.2 },
                { at: 1, value: 1 },
              ],
            },
          ],
        },
      ],
    };

    const { session } = createSession('svg', host, {
      ir,
      config: {
        handlerContributions: [
          {
            registration: 0,
            handlers: {
              box: {
                click: (_event, context) => context.animation.stop(),
              },
            },
          },
        ],
      },
    });

    const box = host.querySelector('[data-retikz-id="box"]');
    expect(box).not.toBeNull();

    let cancelled = false;
    const playSpy = vi.fn(() => {
      cancelled = false;
    });
    const cancelSpy = vi.fn(() => {
      cancelled = true;
    });
    const fakeAnim = {
      playState: 'running',
      currentTime: 0,
      animationName: 'retikz-anim',
      play: playSpy,
      pause: vi.fn(),
      cancel: cancelSpy,
    } as unknown as Animation;
    Object.defineProperty(box, 'getAnimations', {
      configurable: true,
      value: () => (cancelled ? [] : [fakeAnim]),
    });

    // 1. 点击停止动画：浏览器 getAnimations() 不再返回已 cancel 的动画，依赖 renderer 持久化的 stoppedByElement 记录
    box!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // 2. 触发纯水合配置更新（不重建 DOM，但创建新的 SvgHydrationBinding）
    session.updateConfig({
      handlerContributions: [
        {
          registration: 0,
          handlers: {
            box: {
              click: (_event, context) => context.animation.play(),
            },
          },
        },
      ],
    });

    // 3. 更新后的回调调用 play() 应仍能找到之前被 stop 的动画并恢复播放
    box!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(playSpy).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  it('既有 HydrationController 更新遭遇 setup+cleanup 双重失败时不得误入 candidate 清理队列', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const firstClick = vi.fn();
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ type: 'node', id: 'box', position: [10, 10], style: { fill: '#3b82f6' } }],
    };

    const { handle, session } = createSession('svg', host, {
      ir,
      config: {
        handlerContributions: [{ registration: 0, handlers: { box: { click: firstClick } } }],
      },
    });

    const originalAdd = host.addEventListener.bind(host);
    const originalRemove = host.removeEventListener.bind(host);
    let pointerDownRemoveFailures = 1;
    const addSpy = vi.spyOn(host, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'pointerup') throw new Error('add pointerup failed');
      return originalAdd(type, listener, options);
    });
    const removeSpy = vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'pointerdown' && pointerDownRemoveFailures > 0) {
        pointerDownRemoveFailures -= 1;
        throw new Error('cleanup pointerdown failed');
      }
      return originalRemove(type, listener, options);
    });

    // 更新已有控制器：先成功挂 pointerdown，再挂 pointerup 失败，且初次卸载 pointerdown 也失败 → 触发双重失败
    let updateFailure: unknown;
    try {
      session.updateConfig({
        handlerContributions: [
          {
            registration: 0,
            handlers: { box: { click: firstClick, pointerDown: vi.fn(), pointerUp: vi.fn() } },
          },
        ],
      });
    } catch (error) {
      updateFailure = error;
    }
    expect(updateFailure).toEqual(
      expect.objectContaining({ cause: expect.objectContaining({ message: 'add pointerup failed' }) }),
    );

    addSpy.mockRestore();
    removeSpy.mockRestore();

    // 既有控制器仍存活且原有 click 正常工作
    const box = host.querySelector('[data-retikz-id="box"]');
    box!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(firstClick).toHaveBeenCalledTimes(1);

    // 验证既有控制器未进入 candidateHydrationCleanup：单次 dispose 遇 click 解绑失败时只应尝试一次而非两次
    let clickRemoveCalls = 0;
    const failClickRemove = vi.spyOn(host, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'click') {
        clickRemoveCalls += 1;
        throw new Error('click remove failed');
      }
      return originalRemove(type, listener, options);
    });
    expect(() => handle.target.dispose?.()).toThrow('click remove failed');
    expect(clickRemoveCalls).toBe(1);
    failClickRemove.mockRestore();
    handle.target.dispose?.();
    session.dispose();
  });
});
