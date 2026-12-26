// @vitest-environment jsdom
import type { ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { SceneCommit } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { HydrationContext } from '../../src/_hydration';
import type { SceneRuntimeSnapshot } from '../../src/runtime';
import { createBuiltinRenderer } from '../../src/runtime';
import { getRendererExecutor } from '../../src/runtime/renderer';
import { isWaapiAnimationStyleOwned } from '../../src/runtime/svg/waapi';
import {
  SVG_NAMESPACE,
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

describe('内置 SVG 渲染器：按身份复用动画与控制器生命周期', () => {
  it('SVG 按 RuntimeIdentity 保留未变 WAAPI binding，并在 change/remove/replace 后释放旧 binding', () => {
    const root = createSceneIdentity(['root']);
    const identities = ['node-a', 'node-b'].map(id => createSceneIdentity([id]));
    const primitive = (id: string, index: number, duration: number): ScenePrimitive => ({
      type: 'rect',
      id,
      x: index * 40,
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
          duration,
          trigger: 'manual',
        },
      ],
    });
    const snapshot = (revision: number, primitives: Array<ScenePrimitive>): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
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
    const currentPrimitives = [primitive('node-a', 0, 200), primitive('node-b', 1, 300)];
    const changedPrimitives = [currentPrimitives[0], primitive('node-b', 1, 600)];
    const current = snapshot(0, currentPrimitives);
    const changed = snapshot(2, changedPrimitives);
    const removed = snapshot(3, [changedPrimitives[0]]);
    const replaced = snapshot(4, [changedPrimitives[0]]);
    const records: Array<Readonly<{ duration: number; cancel: ReturnType<typeof vi.fn> }>> = [];
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: (_keyframes: unknown, timing: KeyframeAnimationOptions) => {
        const cancel = vi.fn();
        records.push({ duration: Number(timing.duration), cancel });
        return { pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'paused' };
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-test' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(current), {}, 'create');
      mount.commit();
      mount.dispose();
      const aggregate = executor.read().animation;
      const stable = records.find(record => record.duration === 200);
      const changedOld = records.find(record => record.duration === 300);

      expect(stable).toBeDefined();
      expect(changedOld).toBeDefined();

      const stableSnapshot = { ...current, revision: 1 };
      const stablePatch: Extract<SceneCommit, { kind: 'patch' }> = {
        kind: 'patch' as const,
        baseRevision: current.revision,
        revision: stableSnapshot.revision,
        patches: [],
      };
      const preparedStable = executor.prepare(stablePatch, {});
      preparedStable.commit();
      preparedStable.dispose();

      expect(executor.read().animation).toBe(aggregate);

      const update: Extract<SceneCommit, { kind: 'patch' }> = {
        kind: 'patch' as const,
        baseRevision: stableSnapshot.revision,
        revision: changed.revision,
        patches: [updatePrimitive(identities[1], identities[1], changedPrimitives[1])],
      };
      const preparedUpdate = executor.prepare(update, {});
      preparedUpdate.commit();

      expect(records.map(record => record.duration)).toEqual([200, 300, 600]);
      expect(changedOld?.cancel).not.toHaveBeenCalled();

      preparedUpdate.dispose();

      expect(changedOld?.cancel).toHaveBeenCalledTimes(1);
      expect(stable?.cancel).not.toHaveBeenCalled();

      const remove: Extract<SceneCommit, { kind: 'patch' }> = {
        kind: 'patch' as const,
        baseRevision: changed.revision,
        revision: removed.revision,
        patches: [{ kind: 'remove', identity: identities[1] }],
      };
      const preparedRemove = executor.prepare(remove, {});
      preparedRemove.commit();
      preparedRemove.dispose();

      expect(records.find(record => record.duration === 600)?.cancel).toHaveBeenCalledTimes(1);
      expect(stable?.cancel).not.toHaveBeenCalled();

      const replace = snapshotMessage(replaced);
      const preparedReplace = executor.prepare(replace, {});
      preparedReplace.commit();
      preparedReplace.dispose();

      expect(records.map(record => record.duration)).toEqual([200, 300, 600, 200]);
      expect(stable?.cancel).toHaveBeenCalledTimes(1);

      executor.dispose();

      expect(records.at(-1)?.cancel).toHaveBeenCalledTimes(1);
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });

  it('SVG 更换图元类别时移除旧身份并把动画绑定到新元素', () => {
    const root = createSceneIdentity(['root']);
    const identity = createSceneIdentity(['node']);
    const animation = {
      property: 'opacity' as const,
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 300,
      trigger: 'manual' as const,
    };
    const currentPrimitive: ScenePrimitive = {
      type: 'rect',
      id: 'node',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      animations: [animation],
    };
    const nextPrimitive: ScenePrimitive = {
      type: 'path',
      id: 'node',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [20, 20] },
      ],
      animations: [animation],
    };
    const snapshot = (revision: number, primitive: ScenePrimitive): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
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
    const current = snapshot(0, currentPrimitive);
    const next = snapshot(1, nextPrimitive);
    const animatedElements: Array<SVGElement> = [];
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value(this: SVGElement) {
        animatedElements.push(this);
        return { pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), currentTime: 0, playState: 'paused' };
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-element' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(current), {}, 'create');
      mount.commit();
      mount.dispose();
      const prepared = executor.prepare(
        {
          kind: 'patch' as const,
          baseRevision: current.revision,
          revision: next.revision,
          patches: [
            { kind: 'remove', identity },
            {
              kind: 'insert',
              parent: root,
              subtree: {
                primitive: nextPrimitive,
                identities: [{ identity: createSceneIdentity(['new-path']), semanticOwner: identity }],
              },
            },
          ],
        },
        {},
      );
      prepared.commit();
      prepared.dispose();

      expect(animatedElements.map(element => element.localName)).toEqual(['rect', 'path']);

      executor.dispose();
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });

  it('SVG commit 后、prepared dispose 前旧 onEvent binding 已失效，rollback 可恢复', () => {
    const current = animatedScene('#ef4444', { onEvent: 'click' });
    const pair = createCorePair(current, scene('#22c55e'));
    const next = { ...pair.current, revision: 1 };
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const play = vi.fn();
    const animate = vi.fn(() => ({
      pause: vi.fn(),
      play,
      cancel: vi.fn(),
      currentTime: 0,
      playState: 'running',
    }));
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', { configurable: true, value: animate });

    try {
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-retire' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
      mount.commit();
      mount.dispose();
      const target = host.querySelector('[data-retikz-id="node-a"]');
      if (!(target instanceof SVGElement)) throw new Error('expected animated SVG target');

      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(animate).toHaveBeenCalledTimes(1);

      const prepared = executor.prepare(
        { kind: 'patch' as const, baseRevision: pair.current.revision, revision: next.revision, patches: [] },
        { animation: { enabled: false } },
      );
      prepared.commit();
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(animate).toHaveBeenCalledTimes(1);
      expect(play).not.toHaveBeenCalled();

      prepared.rollback();
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(animate).toHaveBeenCalledTimes(1);
      expect(play).toHaveBeenCalledTimes(2);

      prepared.dispose();
      executor.dispose();
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });

  it('SVG retired WAAPI suspension 抛错后 rollback 恢复旧 binding gate', () => {
    const pair = createCorePair(animatedScene('#ef4444', { onEvent: 'click' }), scene('#22c55e'));
    const next = { ...pair.current, revision: 1 };
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    let rejectPause = false;
    const play = vi.fn();
    const pause = vi.fn(() => {
      if (rejectPause) throw new Error('pause rejected');
    });
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: () => ({ pause, play, cancel: vi.fn(), currentTime: 0, playState: 'running' }),
    });

    try {
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-pause-rollback' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
      mount.commit();
      mount.dispose();
      const target = host.querySelector('[data-retikz-id="node-a"]');
      target?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      rejectPause = true;
      const prepared = executor.prepare(
        { kind: 'patch' as const, baseRevision: pair.current.revision, revision: next.revision, patches: [] },
        { animation: { enabled: false } },
      );

      expect(() => prepared.commit()).toThrow('pause rejected');

      rejectPause = false;
      prepared.rollback();
      target?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(play).toHaveBeenCalledTimes(2);

      prepared.dispose();
      executor.dispose();
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });

  it('renderer dispose 后旧 SVG 与 Canvas AnimationControls 不再修改 host', () => {
    const svgPair = createCorePair(animatedScene('#ef4444', 'manual'), animatedScene('#22c55e', 'manual'));
    const svgHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const svgPlay = vi.fn();
    const svgPause = vi.fn();
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: () => ({ pause: svgPause, play: svgPlay, cancel: vi.fn(), currentTime: 0, playState: 'paused' }),
    });

    try {
      const svgRenderer = createBuiltinRenderer({
        backend: 'svg',
        host: svgHost,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-stale-controls' },
      });
      const svgExecutor = getRendererExecutor(svgRenderer);
      if (svgExecutor === undefined) throw new Error('expected builtin SVG renderer executor');

      const svgMount = svgExecutor.prepare(snapshotMessage(svgPair.current), {}, 'create');
      svgMount.commit();
      svgMount.dispose();
      const svgControls = svgExecutor.read().animation;
      svgPause.mockClear();
      svgExecutor.dispose();
      svgControls?.play();
      svgControls?.pause();
      svgControls?.seek(150);

      expect(svgPlay).not.toHaveBeenCalled();
      expect(svgPause).not.toHaveBeenCalled();
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }

    const canvasPair = createCorePair(animatedScene('#ef4444', 'manual'), animatedScene('#22c55e', 'manual'));
    const canvasHost = document.createElement('canvas');
    canvasHost.width = 200;
    canvasHost.height = 100;
    document.body.appendChild(canvasHost);
    const connectedClears = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'clearRect' && this.isConnected) return connectedClears;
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
    const canvasRenderer = createBuiltinRenderer({
      backend: 'canvas',
      host: canvasHost,
      immutableOptions: { backend: 'canvas', idPrefix: 'canvas-stale-controls', devicePixelRatio: 1 },
    });
    const canvasExecutor = getRendererExecutor(canvasRenderer);
    if (canvasExecutor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const canvasMount = canvasExecutor.prepare(snapshotMessage(canvasPair.current), {}, 'create');
    canvasMount.commit();
    canvasMount.dispose();
    const canvasControls = canvasExecutor.read().animation;
    const nextCanvasSnapshot = {
      ...canvasPair.current,
      revision: 1,
    };
    const retired = canvasExecutor.prepare(
      {
        kind: 'patch' as const,
        baseRevision: canvasPair.current.revision,
        revision: nextCanvasSnapshot.revision,
        patches: [],
      },
      { animation: { enabled: false } },
    );
    retired.commit();
    connectedClears.mockClear();
    canvasControls?.seek(100);

    expect(connectedClears).not.toHaveBeenCalled();

    retired.rollback();
    connectedClears.mockClear();
    canvasControls?.seek(100);

    expect(connectedClears).toHaveBeenCalled();

    retired.dispose();
    canvasExecutor.dispose();
    connectedClears.mockClear();
    canvasControls?.seek(150);
    canvasControls?.play();

    expect(connectedClears).not.toHaveBeenCalled();
  });

  it('SVG full reconcile 保留未变 WAAPI binding 接管的 transform styles', () => {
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
          property: 'rotate',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 90 },
          ],
          duration: 300,
          trigger: 'manual',
          origin: 'bottom',
        },
      ],
    };
    const snapshot = (revision: number, width: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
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
    const current = snapshot(0, 100);
    const next = snapshot(1, 120);
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), currentTime: 0, playState: 'paused' }),
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-style' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(current), {}, 'create');
      mount.commit();
      mount.dispose();
      const element = host.querySelector('[data-retikz-anim]');
      if (!(element instanceof SVGElement)) throw new Error('expected animated SVG element');

      const controls = executor.read().animation;
      const transformOrigin = element.style.transformOrigin;

      expect(transformOrigin).not.toBe('');
      expect(element.style.transformBox).toBe('view-box');
      expect(isWaapiAnimationStyleOwned(element, 'transform-origin')).toBe(true);

      const prepared = executor.prepare(
        {
          kind: 'patch' as const,
          baseRevision: current.revision,
          revision: next.revision,
          patches: [],
          root: { layout: next.scene.layout },
        },
        {},
      );
      prepared.commit();
      prepared.dispose();

      expect(host.querySelector('[data-retikz-anim]')).toBe(element);
      expect(executor.read().animation).toBe(controls);
      expect(isWaapiAnimationStyleOwned(element, 'transform-origin')).toBe(true);
      expect(element.style.transformOrigin).toBe(transformOrigin);
      expect(element.style.transformBox).toBe('view-box');

      executor.dispose();
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });

  it('SVG animation binding 分组创建中途失败会释放先前已创建 controls', () => {
    const root = createSceneIdentity(['root']);
    const identities = ['a', 'b'].map(id => createSceneIdentity([id]));
    const primitives: Array<ScenePrimitive> = [200, 300].map((duration, index) => ({
      type: 'rect',
      id: `node-${index}`,
      x: index * 30,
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
          trigger: 'manual',
        },
      ],
    }));
    const snapshot: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives,
      },
      topology: primitives.map((primitive, index) => ({
        identity: identities[index],
        semanticOwner: identities[index],
        parent: root,
        primitivePath: ['primitives', index],
        publicId: primitive.id,
      })),
    };
    let rejectCancel = true;
    const cancel = vi.fn(() => {
      if (rejectCancel) {
        rejectCancel = false;
        throw new Error('created controls cleanup rejected');
      }
    });
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: (_keyframes: unknown, timing: KeyframeAnimationOptions) => {
        if (Number(timing.duration) === 300) throw new Error('second occurrence failed');
        return { pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'paused' };
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-failure' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(snapshot), {}, 'create');

      expect(() => mount.commit()).toThrow('second occurrence failed');

      mount.rollback();
      mount.dispose();

      expect(cancel).toHaveBeenCalledTimes(1);
      expect(() => executor.dispose()).not.toThrow();
      expect(cancel).toHaveBeenCalledTimes(2);
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });

  it('SVG aggregate cleanup 同步重入时先让全部 child controls 失活', () => {
    const animated: IRScene = {
      version: 1,
      type: 'scene',
      children: ['node-a', 'node-b'].map((id, index) => ({
        type: 'node' as const,
        id,
        position: [index * 40, 0] as const,
        animations: [
          {
            property: 'opacity' as const,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1, value: 1 },
            ],
            duration: 300,
            trigger: index === 0 ? ('manual' as const) : ({ onEvent: 'click' } as const),
          },
        ],
      })),
    };
    const snapshot = createCorePair(scene('#ef4444'), animated).next;
    let animationIndex = 0;
    let host: SVGSVGElement | undefined;
    const previousAnimate = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate');
    const animate = vi.fn(() => {
      const index = animationIndex++;
      return {
        pause: vi.fn(),
        play: vi.fn(),
        cancel: vi.fn(() => {
          if (index === 0) host?.querySelector('[data-retikz-id="node-b"]')?.dispatchEvent(new MouseEvent('click'));
        }),
        currentTime: 0,
        playState: 'paused',
      };
    });
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value: animate,
    });

    try {
      host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'svg-animation-reentry' },
      });
      const executor = getRendererExecutor(renderer);
      if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

      const mount = executor.prepare(snapshotMessage(snapshot), {}, 'create');
      mount.commit();
      mount.dispose();

      executor.dispose();

      expect(animate).toHaveBeenCalledTimes(1);
    } finally {
      if (previousAnimate === undefined) delete (SVGElement.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(SVGElement.prototype, 'animate', previousAnimate);
    }
  });
});

describe('SVG 动画 owner 双查与派生支点失效守卫（L-06）', () => {
  it('L-06：轨道数据不变但图元几何变化导致 transformOrigin 改变时，重建 WAAPI binding 而非误复用旧支点', () => {
    const root = createSceneIdentity(['root']);
    const rectId = createSceneIdentity(['box']);
    const rotateTrack = {
      property: 'rotate' as const,
      origin: 'center' as const,
      trigger: 'manual' as const,
      duration: 200,
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 90 },
      ],
    };
    const makeSnap = (revision: number, width: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 120, height: 60 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'rect', id: 'box', x: 0, y: 0, width, height: 20, fill: '#f00', animations: [rotateTrack] },
        ],
      },
      topology: [
        { identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });

    const animateCalls: Array<string> = [];
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: SVGElement) {
        animateCalls.push(this.style.transformOrigin);
        return {
          playState: 'paused',
          currentTime: 0,
          play: vi.fn(),
          pause: vi.fn(),
          cancel: vi.fn(),
        };
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'l06' },
      });
      const executor = getRendererExecutor(renderer)!;

      const s0 = makeSnap(0, 20);
      const p0 = executor.prepare(snapshotMessage(s0), {}, 'create');
      p0.commit();
      p0.dispose();
      expect(animateCalls).toEqual(['10px 10px']);

      const s1 = makeSnap(1, 100);
      const p1 = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(rectId, rectId, s1.scene.primitives[0])],
        },
        {},
      );
      p1.commit();
      p1.dispose();
      expect(animateCalls).toEqual(['10px 10px', '50px 10px']);

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('SVG hydration context.animation 同步控制元素自身与 data-retikz-animation-owner，并隔离单个 finish 失败', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const makeFakeAnim = () => ({
      play: vi.fn(),
      pause: vi.fn(),
      cancel: vi.fn(),
      finish: vi.fn(),
      currentTime: 0,
    });
    const ownAnim = makeFakeAnim();
    const throwingAnim = makeFakeAnim();
    throwingAnim.finish = vi.fn(() => {
      throw new Error('InvalidStateError');
    });
    const secondAnim = makeFakeAnim();
    let captured: HydrationContext | undefined;

    const { session } = createSession('svg', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [{ type: 'node', id: 'n', position: [0, 0], text: 'N' }],
      },
      config: {
        handlerContributions: [
          {
            registration: 0,
            handlers: {
              n: {
                click: (_event, ctx) => {
                  captured = ctx;
                },
              },
            },
          },
        ],
      },
    });

    const element = host.querySelector('[data-retikz-id="n"]')!;
    (element as unknown as { getAnimations: () => Array<unknown> }).getAnimations = () => [ownAnim, throwingAnim];
    const wrapper = document.createElementNS(SVG_NAMESPACE, 'g');
    wrapper.setAttribute('data-retikz-animation-owner', 'n');
    (wrapper as unknown as { getAnimations: () => Array<unknown> }).getAnimations = () => [secondAnim];
    host.appendChild(wrapper);

    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(captured).toBeDefined();

    captured!.animation.restart();
    expect(ownAnim.cancel).toHaveBeenCalledTimes(1);
    expect(ownAnim.play).toHaveBeenCalledTimes(1);
    expect(secondAnim.cancel).toHaveBeenCalledTimes(1);
    expect(secondAnim.play).toHaveBeenCalledTimes(1);

    captured!.animation.seek(120);
    expect(ownAnim.currentTime).toBe(120);
    expect(secondAnim.currentTime).toBe(120);

    expect(() => captured!.animation.stop()).not.toThrow();
    expect(throwingAnim.finish).toHaveBeenCalledTimes(1);
    expect(secondAnim.finish).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  it('B-03：路径新增箭头导致宿主由 <path> 换为 <g> 且共享 pattern descriptor 未变时，重新绑定 WAAPI 事件宿主', () => {
    const root = createSceneIdentity(['root']);
    const edgeId = createSceneIdentity(['edge']);
    const animatedPattern = {
      kind: 'paint' as const,
      id: 'pat',
      spec: { kind: 'pattern' as const, shape: 'dots' as const, size: 8 },
      tile: {
        size: 8,
        motif: [
          {
            type: 'rect' as const,
            x: 0,
            y: 0,
            width: 4,
            height: 4,
            fill: '#f00',
            animations: [
              {
                property: 'opacity' as const,
                duration: 200,
                trigger: { onEvent: 'click' } as const,
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
        ],
      },
    };
    const makeSnap = (revision: number, withArrow: boolean): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 50 },
        resources: { paints: [animatedPattern], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'path',
            id: 'edge',
            commands: [
              { kind: 'move', to: [0, 10] },
              { kind: 'line', to: [60, 10] },
            ],
            fill: { kind: 'resourceRef', id: 'pat' },
            stroke: '#111',
            strokeWidth: 2,
            ...(withArrow
              ? {
                  arrowEnd: {
                    shape: 'stealth',
                    baseSize: 8,
                    refX: 6,
                    markerWidth: 6,
                    markerHeight: 6,
                    marker: [
                      {
                        type: 'path',
                        commands: [
                          { kind: 'move', to: [0, 0] },
                          { kind: 'line', to: [6, 3] },
                        ],
                        fill: { kind: 'contextStroke' },
                      },
                    ],
                  },
                }
              : {}),
          },
        ],
      },
      topology: [
        { identity: edgeId, semanticOwner: edgeId, parent: root, primitivePath: ['primitives', 0], publicId: 'edge' },
      ],
    });

    const animateSpy = vi.fn(() => ({
      playState: 'running',
      currentTime: 0,
      play: vi.fn(),
      pause: vi.fn(),
      cancel: vi.fn(),
    }));
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animateSpy,
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'b03' },
      });
      const executor = getRendererExecutor(renderer)!;

      const s0 = makeSnap(0, false);
      const p0 = executor.prepare(snapshotMessage(s0), {}, 'create');
      p0.commit();
      p0.dispose();
      const oldHost = host.querySelector('[data-retikz-id="edge"]')!;
      expect(oldHost.tagName.toLowerCase()).toBe('path');

      const s1 = makeSnap(1, true);
      const p1 = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(edgeId, edgeId, s1.scene.primitives[0])],
        },
        {},
      );
      p1.commit();
      p1.dispose();
      const newHost = host.querySelector('[data-retikz-id="edge"]')!;
      expect(newHost.tagName.toLowerCase()).toBe('g');
      expect(newHost).not.toBe(oldHost);

      animateSpy.mockClear();
      oldHost.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(animateSpy).toHaveBeenCalledTimes(0);

      newHost.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(animateSpy).toHaveBeenCalledTimes(1);

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('B-05：含 [paused manual, running event] 的 SVG binding 在事务回滚后只恢复原本运行中的动画', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const makeSnap = (revision: number, fill: string): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 50 },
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
                property: 'strokeOpacity',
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
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });

    const created: Array<{ playState: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }> = [];
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value() {
        const inst = {
          playState: 'running',
          currentTime: 0,
          play: vi.fn(() => {
            inst.playState = 'running';
          }),
          pause: vi.fn(() => {
            inst.playState = 'paused';
          }),
          cancel: vi.fn(),
        };
        created.push(inst);
        return inst;
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const renderer = createBuiltinRenderer({
        backend: 'svg',
        host,
        immutableOptions: { backend: 'svg', idPrefix: 'b05' },
      });
      const executor = getRendererExecutor(renderer)!;

      const s0 = makeSnap(0, '#f00');
      const p0 = executor.prepare(snapshotMessage(s0), {}, 'create');
      p0.commit();
      p0.dispose();

      // manual 初始暂停，点击触发事件轨道进入 running
      expect(created).toHaveLength(1);
      expect(created[0].playState).toBe('paused');
      host.querySelector('[data-retikz-id="box"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(created).toHaveLength(2);
      expect(created[1].playState).toBe('running');

      // 触发 snapshotAt=100 事务挂起并回滚：manual 应仍为 paused，event 恢复为 running
      const p1 = executor.prepare(snapshotMessage(makeSnap(1, '#0f0')), { animation: { snapshotAt: 100 } });
      p1.commit();
      expect(created[0].playState).toBe('paused');
      expect(created[1].playState).toBe('paused');

      p1.rollback();
      p1.dispose();
      expect(created[0].playState).toBe('paused');
      expect(created[1].playState).toBe('running');

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });
});
