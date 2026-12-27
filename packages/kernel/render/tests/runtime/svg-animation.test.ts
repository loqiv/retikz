// @vitest-environment jsdom
import type { ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { SceneCommit } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { HydrationContext } from '../../src/_hydration';
import type { SceneRuntimeSnapshot } from '../../src/runtime';
import { createCanvasRenderer } from '../../src/runtime/canvas';
import { createSvgRenderer } from '../../src/runtime/svg';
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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-test' });

      const mount = executor.prepare(snapshotMessage(current), {});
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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-element' });

      const mount = executor.prepare(snapshotMessage(current), {});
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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-retire' });

      const mount = executor.prepare(snapshotMessage(pair.current), {});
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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-pause-rollback' });

      const mount = executor.prepare(snapshotMessage(pair.current), {});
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
      const svgExecutor = createSvgRenderer(svgHost, { idPrefix: 'svg-stale-controls' });

      const svgMount = svgExecutor.prepare(snapshotMessage(svgPair.current), {});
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
    const canvasExecutor = createCanvasRenderer(canvasHost, {
      devicePixelRatio: 1,
    });

    const canvasMount = canvasExecutor.prepare(snapshotMessage(canvasPair.current), {});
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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-style' });

      const mount = executor.prepare(snapshotMessage(current), {});
      mount.commit();
      mount.dispose();
      const element = host.querySelector('[data-retikz-anim]');
      if (!(element instanceof SVGElement)) throw new Error('expected animated SVG element');

      const controls = executor.read().animation;
      const transformOrigin = element.style.transformOrigin;

      expect(transformOrigin).not.toBe('');
      expect(element.style.transformBox).toBe('view-box');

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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-failure' });

      const mount = executor.prepare(snapshotMessage(snapshot), {});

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
      const executor = createSvgRenderer(host, { idPrefix: 'svg-animation-reentry' });

      const mount = executor.prepare(snapshotMessage(snapshot), {});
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
  it('L-06：轨道数据不变但图元几何变化导致 transformOrigin 改变时，声明式更新包装层支点且不中断既有 WAAPI binding', () => {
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
      const executor = createSvgRenderer(host, { idPrefix: 'l06' });

      const s0 = makeSnap(0, 20);
      const p0 = executor.prepare(snapshotMessage(s0), {});
      p0.commit();
      p0.dispose();
      const wrapper = host.querySelector('g')!;
      expect(wrapper.style.transformOrigin).toBe('10px 10px');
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
      expect(host.querySelector('g')).toBe(wrapper);
      expect(wrapper.style.transformOrigin).toBe('50px 10px');
      expect(wrapper.style.transformBox).toBe('view-box');
      expect(animateCalls).toEqual(['10px 10px']);

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('SVG hydration context.animation 同步控制元素自身与 data-retikz-animation-owner，stop 恢复静止态且隔离单条失败', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const makeFakeAnim = () => {
      const anim = {
        playState: 'running',
        play: vi.fn(() => {
          anim.playState = 'running';
        }),
        pause: vi.fn(() => {
          anim.playState = 'paused';
        }),
        cancel: vi.fn(() => {
          anim.playState = 'idle';
        }),
        currentTime: 0,
      };
      return anim;
    };
    const ownAnim = makeFakeAnim();
    const throwingAnim = makeFakeAnim();
    throwingAnim.cancel = vi.fn(() => {
      throw new Error('CancelFailed');
    });
    const secondAnim = makeFakeAnim();
    let captured: HydrationContext | undefined;

    const { session } = createSession('svg', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'n',
            position: [0, 0],
            text: 'N',
            animations: [
              {
                property: 'rotate',
                duration: 200,
                trigger: 'load',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 90 },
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
    const wrapper = host.querySelector('[data-retikz-animation-owner="n"]')!;
    expect(wrapper).not.toBeNull();
    (element as unknown as { getAnimations: () => Array<unknown> }).getAnimations = () =>
      [ownAnim, throwingAnim].filter(anim => anim.playState !== 'idle');
    (wrapper as unknown as { getAnimations: () => Array<unknown> }).getAnimations = () =>
      [secondAnim].filter(anim => anim.playState !== 'idle');

    const querySpy = vi.spyOn(host, 'querySelectorAll');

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

    // stop() 走 cancel() 恢复静止态；即使 getAnimations() 不再返回 idle 动画，后续 pause 不误激活，play 仍可恢复
    expect(() => captured!.animation.stop()).not.toThrow();
    expect(ownAnim.cancel).toHaveBeenCalledTimes(2);
    expect(throwingAnim.cancel).toHaveBeenCalledTimes(2);
    expect(secondAnim.cancel).toHaveBeenCalledTimes(2);
    expect(ownAnim.playState).toBe('idle');
    expect(secondAnim.playState).toBe('idle');

    captured!.animation.pause();
    expect(ownAnim.pause).not.toHaveBeenCalled();
    expect(secondAnim.pause).not.toHaveBeenCalled();

    captured!.animation.play();
    expect(ownAnim.play).toHaveBeenCalledTimes(2);
    expect(secondAnim.play).toHaveBeenCalledTimes(2);
    expect(ownAnim.playState).toBe('running');
    expect(secondAnim.playState).toBe('running');
    expect(querySpy).not.toHaveBeenCalled();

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
      const executor = createSvgRenderer(host, { idPrefix: 'b03' });

      const s0 = makeSnap(0, false);
      const p0 = executor.prepare(snapshotMessage(s0), {});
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
      const executor = createSvgRenderer(host, { idPrefix: 'b05' });

      const s0 = makeSnap(0, '#f00');
      const p0 = executor.prepare(snapshotMessage(s0), {});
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

  it('F-02：WAAPI 旋转切换为静态截帧 snapshotAt 后，旧绑定释放不覆盖新截帧支点样式，rollback 可恢复原始基线', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const makeSnap = (revision: number, trigger: 'manual' | 'load', width: number): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 120, height: 60 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'box',
            x: 0,
            y: 0,
            width,
            height: 20,
            fill: '#f00',
            animations: [
              {
                property: 'rotate',
                origin: 'center',
                trigger,
                duration: 200,
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 90 },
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

    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: () => ({
        playState: 'paused',
        currentTime: 0,
        play: vi.fn(),
        pause: vi.fn(),
        cancel: vi.fn(),
      }),
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const executor = createSvgRenderer(host, { idPrefix: 'f02' });

      const s0 = makeSnap(0, 'manual', 20);
      const p0 = executor.prepare(snapshotMessage(s0), {});
      p0.commit();
      p0.dispose();
      const wrapper = host.querySelector('g')!;
      expect(wrapper.style.transformOrigin).toBe('10px 10px');
      expect(wrapper.style.transformBox).toBe('view-box');

      // 第一次切到 snapshotAt 并回滚：应恢复旧 WAAPI 支点，且不污染栈底空基线
      const sRollback = makeSnap(1, 'load', 60);
      const pRollback = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(boxId, boxId, sRollback.scene.primitives[0])],
        },
        { animation: { snapshotAt: 100 } },
      );
      pRollback.commit();
      expect(host.querySelector('g')).toBe(wrapper);
      expect(wrapper.style.transformOrigin).toBe('30px 10px');
      expect(wrapper.style.transformBox).toBe('view-box');

      pRollback.rollback();
      pRollback.dispose();
      expect(wrapper.style.transformOrigin).toBe('10px 10px');
      expect(wrapper.style.transformBox).toBe('view-box');

      // 正式切到 snapshotAt 并释放旧 WAAPI：新截帧的 transformOrigin 与 transformBox 必须保持不变
      const s1 = makeSnap(1, 'load', 80);
      const p1 = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(boxId, boxId, s1.scene.primitives[0])],
        },
        { animation: { snapshotAt: 100 } },
      );
      p1.commit();
      expect(host.querySelector('g')).toBe(wrapper);
      expect(wrapper.style.transformOrigin).toBe('40px 10px');
      expect(wrapper.style.transformBox).toBe('view-box');

      p1.dispose();
      expect(wrapper.style.transformOrigin).toBe('40px 10px');
      expect(wrapper.style.transformBox).toBe('view-box');

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('F-03：局部替换 SVG 动画后旧聚合句柄失活，不得暂停或释放当前帧复用的子动画，rollback 恢复旧句柄', () => {
    const root = createSceneIdentity(['root']);
    const idA = createSceneIdentity(['a']);
    const idB = createSceneIdentity(['b']);
    const makePrim = (id: string, x: number, duration: number): ScenePrimitive => ({
      type: 'rect',
      id,
      x,
      y: 0,
      width: 20,
      height: 20,
      fill: '#ef4444',
      animations: [
        {
          property: 'opacity',
          duration,
          trigger: 'manual',
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
        },
      ],
    });
    const makeSnap = (revision: number, prims: Array<ScenePrimitive>): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: prims,
      },
      topology: prims.map((prim, index) => ({
        identity: index === 0 ? idA : idB,
        semanticOwner: index === 0 ? idA : idB,
        parent: root,
        primitivePath: ['primitives', index],
        publicId: prim.id,
      })),
    });

    const created: Array<{
      duration: number;
      playState: string;
      currentTime: number;
      play: ReturnType<typeof vi.fn>;
      pause: ReturnType<typeof vi.fn>;
      cancel: ReturnType<typeof vi.fn>;
    }> = [];
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: (_kf: unknown, timing: KeyframeAnimationOptions) => {
        const anim = {
          duration: Number(timing.duration),
          playState: 'running',
          currentTime: 0,
          play: vi.fn(() => {
            anim.playState = 'running';
          }),
          pause: vi.fn(() => {
            anim.playState = 'paused';
          }),
          cancel: vi.fn(() => {
            anim.playState = 'idle';
          }),
        };
        created.push(anim);
        return anim;
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const executor = createSvgRenderer(host, { idPrefix: 'f03' });

      const a = makePrim('a', 0, 200);
      const b0 = makePrim('b', 40, 300);
      const b1 = makePrim('b', 40, 600);

      const p0 = executor.prepare(snapshotMessage(makeSnap(0, [a, b0])), {});
      p0.commit();
      p0.dispose();
      const h0 = executor.read().animation!;
      const animA = created[0];
      h0.play();
      expect(animA.playState).toBe('running');

      // 局部更新 B 并回滚：H0 应重新生效，仍可控制 A
      const pRollback = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(idB, idB, b1)],
        },
        {},
      );
      pRollback.commit();
      pRollback.rollback();
      pRollback.dispose();

      h0.seek(42);
      expect(animA.currentTime).toBe(42);

      // 正式提交 B -> B1：A 被复用，旧句柄 H0 失活，不得影响或释放 A
      const p1 = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(idB, idB, b1)],
        },
        {},
      );
      p1.commit();
      p1.dispose();
      const h1 = executor.read().animation!;
      expect(h1).not.toBe(h0);

      animA.pause.mockClear();
      animA.cancel.mockClear();
      h0.pause();
      h0.seek(99);
      h0.dispose();
      expect(animA.pause).not.toHaveBeenCalled();
      expect(animA.cancel).not.toHaveBeenCalled();
      expect(animA.currentTime).toBe(42);
      expect(h0.isRunning).toBe(false);

      // 新句柄 H1 仍正常控制复用的 A
      h1.seek(75);
      expect(animA.currentTime).toBe(75);

      executor.dispose();
      expect(animA.cancel).toHaveBeenCalledTimes(1);
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('F-07：prepareSuspend 读取 playState 抛错时，rollback 仍恢复旧控制器的 gate 与运行能力', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const makeSnap = (revision: number, fill: string): SceneRuntimeSnapshot => ({
      revision,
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
            ],
          },
        ],
      },
      topology: [
        { identity: boxId, semanticOwner: boxId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });

    let failPlayState = false;
    const play = vi.fn();
    const pause = vi.fn();
    const cancel = vi.fn();
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: () => ({
        get playState() {
          if (failPlayState) throw new Error('playState read failed');
          return 'running';
        },
        currentTime: 0,
        play,
        pause,
        cancel,
      }),
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const executor = createSvgRenderer(host, { idPrefix: 'f07' });

      const p0 = executor.prepare(snapshotMessage(makeSnap(0, '#f00')), {});
      p0.commit();
      p0.dispose();
      const h0 = executor.read().animation!;

      failPlayState = true;
      const p1 = executor.prepare(snapshotMessage(makeSnap(1, '#0f0')), { animation: { snapshotAt: 50 } });
      expect(() => p1.commit()).toThrow('playState read failed');

      failPlayState = false;
      p1.rollback();
      p1.dispose();

      // rollback 后 gate 必须重新打开，旧句柄仍可正常 play()
      play.mockClear();
      h0.play();
      expect(play).toHaveBeenCalledTimes(1);
      expect(h0.isRunning).toBe(true);

      executor.dispose();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });

  it('D-06：SVG 仅含 CSS load 动画时，全局 AnimationControls 可读取状态并控制 play/pause/seek/dispose', () => {
    const root = createSceneIdentity(['root']);
    const boxId = createSceneIdentity(['box']);
    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 60, height: 40 },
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
                property: 'opacity',
                duration: 200,
                trigger: 'load',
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

    const cssAnim = {
      animationName: 'retikz-d06-k0',
      playState: 'running',
      currentTime: 40,
      play: vi.fn(() => {
        cssAnim.playState = 'running';
      }),
      pause: vi.fn(() => {
        cssAnim.playState = 'paused';
      }),
      cancel: vi.fn(() => {
        cssAnim.playState = 'idle';
      }),
    };

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const executor = createSvgRenderer(host, { idPrefix: 'd06' });
    const mount = executor.prepare(snapshotMessage(snap), {});
    mount.commit();
    mount.dispose();

    const animatedEl = host.querySelector('[class]')!;
    Object.defineProperty(animatedEl, 'getAnimations', { configurable: true, value: () => [cssAnim] });

    const controls = executor.read().animation!;
    expect(controls.isRunning).toBe(true);
    expect(controls.time).toBe(40);

    controls.pause();
    expect(cssAnim.pause).toHaveBeenCalledTimes(1);
    expect(controls.isRunning).toBe(false);

    controls.seek(120);
    expect(cssAnim.currentTime).toBe(120);

    controls.play();
    expect(cssAnim.play).toHaveBeenCalledTimes(1);
    expect(controls.isRunning).toBe(true);

    executor.dispose();
    expect(cssAnim.cancel).toHaveBeenCalledTimes(1);
  });
});

describe('SVG 单趟物化与零全树 DOM 扫描回归守卫', () => {
  it('首挂、全量对账与全局动画控制（CSS + WAAPI + <defs> 资源动画）全链路零 host.querySelectorAll 调用', () => {
    const root = createSceneIdentity(['root']);
    const cssId = createSceneIdentity(['css-box']);
    const waapiId = createSceneIdentity(['waapi-box']);
    const makeSnap = (revision: number, fill: string): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 120, height: 60 },
        resources: {
          paints: [
            {
              kind: 'paint',
              id: 'pat',
              spec: { kind: 'pattern', shape: 'dots', size: 8 },
              tile: {
                size: 8,
                motif: [
                  {
                    type: 'rect',
                    x: 0,
                    y: 0,
                    width: 4,
                    height: 4,
                    fill: '#0ea5e9',
                    animations: [
                      {
                        property: 'opacity',
                        duration: 240,
                        trigger: 'manual',
                        keyframes: [
                          { at: 0, value: 0.2 },
                          { at: 1, value: 1 },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
          clips: [],
        },
        animations: [],
        primitives: [
          {
            type: 'rect',
            id: 'css-box',
            x: 0,
            y: 0,
            width: 24,
            height: 24,
            fill,
            animations: [
              {
                property: 'opacity',
                duration: 200,
                trigger: 'load',
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
          },
          {
            type: 'rect',
            id: 'waapi-box',
            x: 40,
            y: 0,
            width: 24,
            height: 24,
            fill: { kind: 'resourceRef', id: 'pat' },
            animations: [
              {
                property: 'opacity',
                duration: 300,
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
        { identity: cssId, semanticOwner: cssId, parent: root, primitivePath: ['primitives', 0], publicId: 'css-box' },
        {
          identity: waapiId,
          semanticOwner: waapiId,
          parent: root,
          primitivePath: ['primitives', 1],
          publicId: 'waapi-box',
        },
      ],
    });

    const cssAnim = {
      animationName: 'retikz-sp-k0',
      playState: 'running',
      currentTime: 25,
      play: vi.fn(() => {
        cssAnim.playState = 'running';
      }),
      pause: vi.fn(() => {
        cssAnim.playState = 'paused';
      }),
      cancel: vi.fn(() => {
        cssAnim.playState = 'idle';
      }),
    };
    const waapiAnims: Array<{
      playState: string;
      currentTime: number;
      play: ReturnType<typeof vi.fn>;
      pause: ReturnType<typeof vi.fn>;
      cancel: ReturnType<typeof vi.fn>;
    }> = [];
    const origAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: () => {
        const anim = {
          playState: 'running',
          currentTime: 0,
          play: vi.fn(() => {
            anim.playState = 'running';
          }),
          pause: vi.fn(() => {
            anim.playState = 'paused';
          }),
          cancel: vi.fn(() => {
            anim.playState = 'idle';
          }),
        };
        waapiAnims.push(anim);
        return anim;
      },
    });

    try {
      const host = document.createElementNS(SVG_NAMESPACE, 'svg');
      const querySpy = vi.spyOn(host, 'querySelectorAll');
      const executor = createSvgRenderer(host, { idPrefix: 'sp' });

      // 1. 首挂单趟物化
      const mount = executor.prepare(snapshotMessage(makeSnap(0, '#ef4444')), {});
      mount.commit();
      mount.dispose();
      expect(querySpy).not.toHaveBeenCalled();
      expect(waapiAnims).toHaveLength(2);

      // 为已挂载的 CSS 动画节点注入 getAnimations（不走 querySpy，用原生 children 定位）
      const cssElement = Array.from(host.children).find(el => el.getAttribute('data-retikz-id') === 'css-box')!;
      Object.defineProperty(cssElement, 'getAnimations', { configurable: true, value: () => [cssAnim] });

      const controls0 = executor.read().animation!;
      expect(controls0.isRunning).toBe(true);
      controls0.pause();
      controls0.seek(80);
      expect(controls0.time).toBe(80);
      controls0.play();
      expect(cssAnim.pause).toHaveBeenCalledTimes(1);
      expect(cssAnim.currentTime).toBe(80);
      expect(waapiAnims.every(anim => anim.currentTime === 80)).toBe(true);
      expect(cssAnim.play).toHaveBeenCalledTimes(1);
      expect(querySpy).not.toHaveBeenCalled();

      // 2. 全量对账（更新非动画填充色，走 reconcileDocumentPlan 单趟）
      const s1 = makeSnap(1, '#22c55e');
      const update = executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(cssId, cssId, s1.scene.primitives[0])],
        },
        {},
      );
      update.commit();
      update.dispose();
      expect(querySpy).not.toHaveBeenCalled();

      const controls1 = executor.read().animation!;
      controls1.seek(110);
      expect(cssAnim.currentTime).toBe(110);
      expect(waapiAnims.every(anim => anim.currentTime === 110)).toBe(true);
      expect(querySpy).not.toHaveBeenCalled();

      executor.dispose();
      expect(querySpy).not.toHaveBeenCalled();
    } finally {
      if (origAnimate === undefined) Reflect.deleteProperty(Element.prototype, 'animate');
      else Object.defineProperty(Element.prototype, 'animate', origAnimate);
    }
  });
});
