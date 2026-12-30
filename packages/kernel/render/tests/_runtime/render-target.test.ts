import type { IRScene } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';
import { isRetikzError } from '@retikz/foundation';
import { createSceneIdentity, SceneReconciler } from '@retikz/reconciler';
import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';
import { describe, expect, it, vi } from 'vitest';

import {
  RenderTracePhase,
  RenderTraceUnit,
  RetikzRenderError,
  RetikzRenderErrorCode,
  createRenderTarget,
} from '../../src';
import type { InputRenderRuntimeConfig } from '../../src';
import { prepareRuntimeConfig } from '../../src/_runtime';
import { RendererExecutor } from '../../src/_runtime/renderer';
import type { RendererReceipt } from '../../src/_runtime/renderer';
import { isRetikzRenderError } from '../../src/error';
import { createRenderTargetWithExecutor } from '../../src/target';

const scene = (text: string): IRScene => ({
  version: 1,
  type: 'scene',
  children: [{ type: 'node', id: 'node-a', position: [0, 0], text }],
});

const svgHost = Object.freeze({ tagName: 'svg', namespaceURI: 'http://www.w3.org/2000/svg' }) as SVGSVGElement;

const noopToken = (): ReconcilerPreparedCommit =>
  Object.freeze({
    commit: () => undefined,
    rollback: () => undefined,
    dispose: () => undefined,
  });

const createExecutorHarness = () => {
  let current: SceneCommit | undefined;
  const messages: Array<SceneCommit> = [];
  const prepare = vi.fn((message: SceneCommit) => {
    const previous = current;
    return {
      commit: () => {
        messages.push(message);
        current = message;
      },
      rollback: () => {
        current = previous;
      },
      dispose: () => undefined,
    };
  });
  const read = vi.fn(() => {
    if (current === undefined) throw new Error('renderer is not committed');
    return Object.freeze({ revision: current.revision });
  });
  const dispose = vi.fn();
  const executor = new RendererExecutor(message => prepare(message), read, dispose);

  return { executor, prepare, read, dispose, messages };
};

const createHarness = (initialScene: IRScene = scene('A'), trace?: PerformanceTraceSink) => {
  const renderer = createExecutorHarness();
  let config: InputRenderRuntimeConfig = {};
  const handle = createRenderTargetWithExecutor(
    {
      trace,
      backend: 'svg',
      host: svgHost,
      options: { idPrefix: 'test' },
      configuration: () => config,
    },
    renderer.executor,
  );
  const session = Object.assign(
    new SceneReconciler({ onWarn: () => undefined }, { target: handle.target, shouldCaptureProvenance: true }),
    {
      updateConfig: (next: InputRenderRuntimeConfig) => {
        const previous = config;
        config = next;
        try {
          return session.updateTarget();
        } catch (cause) {
          config = previous;
          throw cause;
        }
      },
    },
  );
  session.mount(initialScene);
  return { renderer, handle, session };
};

describe('@retikz/render 公共契约', () => {
  it('公开稳定错误码、具名错误和类型守卫', () => {
    const cause = new Error('invalid patch');
    const details = { source: 'test' };
    const error = new RetikzRenderError({
      code: RetikzRenderErrorCode.RuntimeScenePatchInvalid,
      cause,
      details,
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('RetikzRenderError');
    expect(error.code).toBe(RetikzRenderErrorCode.RuntimeScenePatchInvalid);
    expect(error.cause).toBe(cause);
    expect(error.details).toBe(details);
    expect(Object.isFrozen(error.details)).toBe(false);
    expect(isRetikzError(error)).toBe(true);
    expect(Object.hasOwn(error, 'cause')).toBe(true);
    expect(Object.getOwnPropertyNames(error)).toContain('cause');
    expect(isRetikzRenderError(error)).toBe(true);
    expect(isRetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchInvalid })).toBe(false);
  });

  it('省略时保留自己的 undefined 原因', () => {
    const error = new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererDisposed });

    expect(error).toBeInstanceOf(RetikzRenderError);
    expect(error.name).toBe('RetikzRenderError');
    expect(error.message).toBe(RetikzRenderErrorCode.RuntimeRendererDisposed);
    expect(error.details).toEqual({});
    expect(Object.isFrozen(error.details)).toBe(true);
    expect(Object.hasOwn(error, 'cause')).toBe(true);
    expect(error.cause).toBeUndefined();
    expect(Object.getOwnPropertyNames(error)).toContain('cause');
    expect(isRetikzError(error)).toBe(true);
    expect(isRetikzRenderError(error)).toBe(true);
  });
});

describe('prepareRuntimeConfig', () => {
  it('借用有序配置，不冻结调用方的 handlers', () => {
    const click = vi.fn();
    const protoClick = vi.fn();
    const input = {
      handlerContributions: [
        {
          registration: 0,
          handlers: { node: { click }, ['__proto__']: { click: protoClick } },
        },
      ],
      animation: { enabled: true, snapshotAt: 12 },
      width: 320,
      height: 180,
    };

    const config = prepareRuntimeConfig(input);
    expect(config).toBe(input);
    expect(config.handlerContributions?.[0]?.handlers.node?.click).toBe(click);
    expect(config.handlerContributions?.[0]?.handlers['__proto__']?.click).toBe(protoClick);
    expect(Object.isFrozen(input.handlerContributions[0].handlers.node)).toBe(false);
  });

  it('按 registration 排序，并拒绝重复 registration 与非法动态字段', () => {
    const inputConfig = {
      handlerContributions: [
        { registration: 2, handlers: {} },
        { registration: 0, handlers: {} },
      ],
    };
    const sorted = prepareRuntimeConfig(inputConfig);
    expect(inputConfig.handlerContributions.map(item => item.registration)).toEqual([2, 0]);
    expect(sorted.handlerContributions?.map(item => item.registration)).toEqual([0, 2]);

    for (const input of [
      {
        handlerContributions: [
          { registration: 0, handlers: {} },
          { registration: 0, handlers: {} },
        ],
      },
      { animation: { snapshotAt: Number.NaN } },
      { width: -1 },
      { height: Number.POSITIVE_INFINITY },
    ]) {
      try {
        prepareRuntimeConfig(input);
        throw new Error('expected invalid config to fail');
      } catch (error) {
        expect(error).toEqual(
          expect.objectContaining({
            code: RetikzRenderErrorCode.RuntimeInputInvalid,
          }),
        );
      }
    }
  });
});

describe('createRenderTarget', () => {
  it('首次准备失败后释放未提交的 renderer 执行器', () => {
    const dispose = vi.fn();
    const executor = new RendererExecutor(
      () => {
        throw new Error('prepare failed');
      },
      () => {
        throw new Error('not mounted');
      },
      dispose,
    );
    const handle = createRenderTargetWithExecutor(
      {
        backend: 'svg',
        host: svgHost,
        options: { idPrefix: 'failed' },
        configuration: () => ({}),
      },
      executor,
    );
    const session = new SceneReconciler({}, { target: handle.target, shouldCaptureProvenance: true });
    expect(() => session.mount(scene('A'))).toThrow();
    session.dispose();
    session.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('initial mount 后只经 session committed cache 暴露 renderer read', () => {
    const { renderer, handle } = createHarness();

    expect(renderer.prepare).toHaveBeenCalledTimes(1);
    expect(renderer.read).toHaveBeenCalledTimes(1);

    const first = handle.read();

    expect(first.snapshot.revision).toBe(0);
    expect(handle.read()).toBe(first);
    expect(renderer.read).toHaveBeenCalledTimes(1);
  });

  it('空场景也有完整的资源与动画字段，渲染快照直接借用编译结果', () => {
    const { session, handle } = createHarness({ version: 1, type: 'scene', children: [] });
    const compiled = session.read().compilation.result.scene;
    expect(handle.read().snapshot.scene).toBe(compiled);
    expect(compiled.resources).toEqual({ paints: [], clips: [] });
    expect(compiled.animations).toEqual([]);
    expect(Object.isFrozen(compiled.layout)).toBe(false);
    session.dispose();
  });

  it('Core update 原子提交 Patch 与 next snapshot', () => {
    const trace = vi.fn();
    const initial: IRScene = {
      ...scene('A'),
      children: [{ ...scene('A').children[0], style: { fill: '#ef4444' } }],
    };
    const { renderer, handle, session } = createHarness(initial, trace);
    const previous = handle.read();

    session.replace({
      ...initial,
      children: [{ ...initial.children[0], style: { fill: '#22c55e' } }],
    });

    const next = handle.read();

    expect(next).not.toBe(previous);
    expect(next.snapshot.revision).toBe(1);
    expect(next.snapshot.root).toEqual({ path: ['root'] });
    expect(trace.mock.calls.map(([record]) => [record.owner, record.phase, record.unit])).toEqual([
      ['kernel/render/svg', RenderTracePhase.Commit, RenderTraceUnit.SceneChange],
      ['kernel/render/svg', RenderTracePhase.Update, RenderTraceUnit.SceneChange],
    ]);
    expect(renderer.prepare).toHaveBeenCalledTimes(2);
    expect(renderer.read).toHaveBeenCalledTimes(2);
    expect(renderer.messages[1]).toMatchObject({ kind: 'snapshot', revision: 1 });
  });

  it('config-only update 以 empty Patch 连续推进 lineage，prepare 前不调用 read', () => {
    const { renderer, handle, session } = createHarness();
    const callsBefore = renderer.read.mock.calls.length;

    session.updateConfig({
      animation: { enabled: false },
    });

    expect(renderer.prepare).toHaveBeenCalledTimes(2);
    expect(renderer.prepare.mock.invocationCallOrder[0]).toBeLessThan(
      renderer.read.mock.invocationCallOrder.at(-1) ?? 0,
    );
    expect(renderer.read).toHaveBeenCalledTimes(callsBefore + 1);
    expect(renderer.messages[1]).toEqual({ kind: 'patch', baseRevision: 0, revision: 1, patches: [] });
    expect(handle.read().snapshot.revision).toBe(1);
  });

  it('renderer read 与 committed lineage 不一致时回滚并保留旧 public read', () => {
    let stale: SceneCommit | undefined;
    const executor = new RendererExecutor(
      message => {
        stale ??= message;
        return noopToken();
      },
      () => {
        if (stale === undefined) throw new Error('missing snapshot');
        return Object.freeze({ revision: stale.revision });
      },
      () => undefined,
    );
    const handle = createRenderTargetWithExecutor(
      {
        backend: 'svg',
        host: svgHost,
        options: { idPrefix: 'stale' },
        configuration: () => ({}),
      },
      executor,
    );

    const session = new SceneReconciler(
      { onWarn: () => undefined },
      { target: handle.target, shouldCaptureProvenance: true },
    );
    session.mount(scene('A'));
    const before = handle.read();

    expect(() => session.updateTarget()).toThrowError(RetikzRenderError);
    expect(session.read().revision).toBe(0);
    expect(handle.read()).toBe(before);

    expect(() => session.replace(scene('B'))).toThrowError(RetikzRenderError);
    expect(session.read().revision).toBe(0);
    expect(handle.read()).toBe(before);
  });

  it('后端只返回版本，宿主完整帧由 Render 维护', () => {
    const { renderer, handle, session } = createHarness();
    expect(renderer.read()).toEqual({ revision: 0 });
    expect(handle.read().snapshot.scene).toBe(session.read().compilation.result.scene);
    session.dispose();
  });

  it('公开 Runtime 仅重试失败 renderer cleanup，成功后进入幂等 disposed 状态', () => {
    const disposeFailure = new Error('dispose rejected');
    let remainingFailures = 2;
    const dispose = vi.fn(() => {
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        throw disposeFailure;
      }
    });
    let current: SceneCommit | undefined;

    const prepare = (snapshot: SceneCommit): ReconcilerPreparedCommit => {
      const previous = current;
      return Object.freeze({
        commit: () => {
          current = snapshot;
        },
        rollback: () => {
          current = previous;
        },
        dispose: () => undefined,
      });
    };

    const executor = new RendererExecutor(
      message => prepare(message),
      () => {
        if (current === undefined) throw new Error('renderer is not committed');
        return Object.freeze({ revision: current.revision });
      },
      dispose,
    );

    const handle = createRenderTargetWithExecutor(
      {
        backend: 'svg',
        host: svgHost,
        options: { idPrefix: 'dispose-retry' },
        configuration: () => ({}),
      },
      executor,
    );

    const session = new SceneReconciler(
      { onWarn: () => undefined },
      { target: handle.target, shouldCaptureProvenance: true },
    );
    session.mount(scene('dispose'));

    expect(() => session.dispose()).not.toThrow();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(session.diagnostics()).toEqual([
      expect.objectContaining({ code: 'RECONCILER_CLEANUP_FAILED', cause: disposeFailure }),
    ]);
    expect(() => handle.read()).toThrowError(
      expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeScenePatchSnapshotMismatch }),
    );

    expect(() => session.dispose()).not.toThrow();
    expect(() => session.dispose()).not.toThrow();
    expect(dispose).toHaveBeenCalledTimes(3);
  });

  it('拒绝 backend/host mismatch，并以 Render error 暴露 cause', () => {
    expect(() =>
      createRenderTarget({
        backend: 'svg',
        host: Object.freeze({ tagName: 'canvas' }) as unknown as SVGSVGElement,
        options: { idPrefix: 'invalid' },
        configuration: () => ({}),
      }),
    ).toThrowError(expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeParticipantInputInvalid }));
  });

  it('把 renderer 未知 prepare throw 包装为稳定 RetikzRenderError cause', () => {
    const executor = new RendererExecutor(
      () => {
        throw new Error('renderer failed');
      },
      () => {
        throw new Error('unused');
      },
      () => undefined,
    );
    const handle = createRenderTargetWithExecutor(
      {
        backend: 'svg',
        host: svgHost,
        options: { idPrefix: 'throw' },
        configuration: () => ({}),
      },
      executor,
    );

    try {
      new SceneReconciler({ onWarn: () => undefined }, { target: handle.target, shouldCaptureProvenance: true }).mount(
        scene('A'),
      );
      throw new Error('expected create to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzRenderError);

      const runtime = error as RetikzRenderError;

      expect(runtime.code).toBe(RetikzRenderErrorCode.RuntimeRendererPrepareFailed);
      expect(runtime.cause).toEqual(expect.objectContaining({ message: 'renderer failed' }));
    }
  });

  it('保留 renderer prepare 已抛出的 RetikzRenderError identity 与 code', () => {
    const expected = new RetikzRenderError({
      code: RetikzRenderErrorCode.RuntimeScenePatchInvalid,
      cause: Object.freeze({ fixture: true }),
    });

    const executor = new RendererExecutor(
      () => {
        throw expected;
      },
      () => {
        throw new Error('unused');
      },
      () => undefined,
    );
    const handle = createRenderTargetWithExecutor(
      {
        backend: 'svg',
        host: svgHost,
        options: { idPrefix: 'session-error' },
        configuration: () => ({}),
      },
      executor,
    );

    try {
      new SceneReconciler({ onWarn: () => undefined }, { target: handle.target, shouldCaptureProvenance: true }).mount(
        scene('A'),
      );
      throw new Error('expected create to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzRenderError);
      expect(error).toBe(expected);
    }
  });

  it('把 renderer read getter throw 包装为稳定 snapshot mismatch cause', () => {
    const getterFailure = new Error('read getter failed');

    const executor = new RendererExecutor(
      noopToken,
      () =>
        new Proxy({ revision: 0 } satisfies RendererReceipt, {
          get: () => {
            throw getterFailure;
          },
        }),
      () => undefined,
    );
    const handle = createRenderTargetWithExecutor(
      {
        backend: 'svg',
        host: svgHost,
        options: { idPrefix: 'read-getter' },
        configuration: () => ({}),
      },
      executor,
    );

    try {
      new SceneReconciler({ onWarn: () => undefined }, { target: handle.target, shouldCaptureProvenance: true }).mount(
        scene('A'),
      );
      throw new Error('expected create to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzRenderError);

      const runtime = error as RetikzRenderError;

      expect(runtime.code).toBe(RetikzRenderErrorCode.RuntimeScenePatchSnapshotMismatch);
      expect(runtime.cause).toBe(getterFailure);
    }
  });
});

it('L-09：renderer dispose 同步重入时不重复调用外部 dispose，抛错后仍允许显式重试', () => {
  const host = Object.freeze({ tagName: 'svg' }) as unknown as SVGSVGElement;
  let reentrantAttempted = false;
  let shouldThrow = true;
  let calls = 0;
  const targetHolder: { dispose?: () => void } = {};

  const executor = new RendererExecutor(
    () => ({ commit: () => undefined, rollback: () => undefined, dispose: () => undefined }),
    () => ({ revision: 0 }),
    () => {
      calls += 1;
      if (!reentrantAttempted) {
        reentrantAttempted = true;
        targetHolder.dispose?.();
      }
      if (shouldThrow) {
        shouldThrow = false;
        throw new Error('transient dispose error');
      }
    },
  );

  const handle = createRenderTargetWithExecutor(
    {
      backend: 'svg',
      host,
      options: { idPrefix: 'reentrant' },
      configuration: () => ({}),
    },
    executor,
  );
  targetHolder.dispose = () => handle.target.dispose?.();

  expect(() => handle.target.dispose?.()).toThrow('transient dispose error');
  expect(calls).toBe(1);
  expect(() => handle.target.dispose?.()).not.toThrow();
  expect(calls).toBe(2);
  expect(() => handle.target.dispose?.()).not.toThrow();
  expect(calls).toBe(2);
});

it('B-01：token.rollback 抛错后 target.read 仍恢复至旧版本', () => {
  const host = Object.freeze({ tagName: 'svg' }) as unknown as SVGSVGElement;
  let committedRevision: number | undefined;
  const executor = new RendererExecutor(
    message => {
      const previous = committedRevision;
      return {
        commit: () => {
          committedRevision = message.revision;
        },
        rollback: () => {
          committedRevision = previous;
          throw new Error('rollback boom');
        },
        dispose: () => undefined,
      };
    },
    () => ({ revision: committedRevision! }),
    () => undefined,
  );

  const handle = createRenderTargetWithExecutor(
    {
      backend: 'svg',
      host,
      options: { idPrefix: 'b01' },
      configuration: () => ({}),
    },
    executor,
  );

  const s0: SceneCommit = {
    kind: 'snapshot',
    revision: 0,
    scene: {
      layout: { x: 0, y: 0, width: 10, height: 10 },
      resources: { paints: [], clips: [] },
      animations: [],
      primitives: [],
    },
    identities: [],
  };
  const p0 = handle.target.prepare(s0);
  p0.commit();
  p0.dispose();
  expect(handle.read().snapshot.revision).toBe(0);

  const p1 = handle.target.prepare({ ...s0, revision: 1 });
  p1.commit();
  expect(handle.read().snapshot.revision).toBe(1);
  expect(() => p1.rollback()).toThrow('rollback boom');
  expect(handle.read().snapshot.revision).toBe(0);
  handle.target.dispose?.();
});

it('B-02：重入 dispose 抛错时不阻断后续显式重试', () => {
  const host = Object.freeze({ tagName: 'svg' }) as unknown as SVGSVGElement;
  let committedRevision: number | undefined;
  let reenter = true;
  let failOnce = true;
  let disposeCalls = 0;
  const holder: { dispose?: () => void } = {};

  const executor = new RendererExecutor(
    message => ({
      commit: () => {
        committedRevision = message.revision;
      },
      rollback: () => undefined,
      dispose: () => undefined,
    }),
    () => ({ revision: committedRevision! }),
    () => {
      disposeCalls += 1;
      if (reenter) {
        reenter = false;
        holder.dispose?.();
      }
      if (failOnce) {
        failOnce = false;
        throw new Error('dispose fail');
      }
    },
  );

  const s0: SceneCommit = {
    kind: 'snapshot',
    revision: 0,
    scene: {
      layout: { x: 0, y: 0, width: 10, height: 10 },
      resources: { paints: [], clips: [] },
      animations: [],
      primitives: [],
    },
    identities: [],
  };
  const renderTarget = createRenderTargetWithExecutor(
    {
      backend: 'svg',
      host,
      options: { idPrefix: 'dispose-retry' },
      configuration: () => ({}),
    },
    executor,
  );
  const p0 = renderTarget.target.prepare(s0);
  p0.commit();
  p0.dispose();

  holder.dispose = () => renderTarget.target.dispose?.();
  expect(() => renderTarget.target.dispose?.()).toThrow('dispose fail');
  expect(disposeCalls).toBe(1);
  expect(() => renderTarget.target.dispose?.()).not.toThrow();
  expect(disposeCalls).toBe(2);
});

it('已释放 RenderTargetController 再次 prepare 抛出 RuntimeRendererDisposed 且 RetikzRenderError 显式参数不可被覆盖', () => {
  const host = Object.freeze({ tagName: 'svg' }) as unknown as SVGSVGElement;
  const executor = new RendererExecutor(
    () => ({ commit: () => undefined, rollback: () => undefined, dispose: () => undefined }),
    () => ({ revision: 0 }),
    () => undefined,
  );
  const renderTarget = createRenderTargetWithExecutor(
    {
      backend: 'svg',
      host,
      options: { idPrefix: 'disposed-code' },
      configuration: () => ({}),
    },
    executor,
  );
  renderTarget.target.dispose?.();

  expect(() =>
    renderTarget.target.prepare({
      kind: 'snapshot',
      revision: 0,
      scene: {
        layout: { x: 0, y: 0, width: 10, height: 10 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [],
      },
      identities: [],
    }),
  ).toThrowError(expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeRendererDisposed }));

  const err = new RetikzRenderError(RetikzRenderErrorCode.Canvas, 'explicit', {
    ...({ code: RetikzRenderErrorCode.Runtime, message: 'spoofed' } as Record<string, unknown>),
  });
  expect(err.code).toBe(RetikzRenderErrorCode.Canvas);
  expect(err.message).toBe('explicit');
});

it('过期事务 commit 基线校验失败后 rollback 不得覆盖后提交成功的已提交状态', () => {
  let committedRevision = -1;
  const executor = new RendererExecutor(
    (_message, snapshot) => {
      const prior = committedRevision;
      let applied = false;
      return {
        commit: () => {
          committedRevision = snapshot.revision;
          applied = true;
        },
        rollback: () => {
          if (applied) committedRevision = prior;
        },
        dispose: () => undefined,
      };
    },
    () => ({ revision: committedRevision }),
    () => undefined,
  );
  const renderTarget = createRenderTargetWithExecutor(
    {
      backend: 'svg',
      host: svgHost,
      options: { idPrefix: 'stale-rollback' },
      configuration: () => ({}),
    },
    executor,
  );

  const makeSnapshot = (revision: number, fill: string): Extract<SceneCommit, { kind: 'snapshot' }> => ({
    kind: 'snapshot',
    revision,
    scene: {
      layout: { x: 0, y: 0, width: 40, height: 40 },
      resources: { paints: [], clips: [] },
      animations: [],
      primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill }],
    },
    identities: [{ identity: createSceneIdentity(['box']), semanticOwner: createSceneIdentity(['box']) }],
  });

  const mount = renderTarget.target.prepare(makeSnapshot(0, '#111111'));
  mount.commit();
  mount.dispose();
  expect(renderTarget.read().snapshot.revision).toBe(0);

  // 同一基线 revision 0 下并发准备事务 A 与过期事务 B
  const txA = renderTarget.target.prepare(makeSnapshot(1, '#222222'));
  const txB = renderTarget.target.prepare(makeSnapshot(1, '#333333'));

  txA.commit();
  txA.dispose();
  expect(renderTarget.read().snapshot.revision).toBe(1);

  // 过期事务 B commit 因基线失配失败，随后 rollback / dispose 不得把已提交状态回退到 revision 0
  expect(() => txB.commit()).toThrowError(
    expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeScenePatchRevisionMismatch }),
  );
  txB.rollback();
  txB.dispose();

  expect(renderTarget.read().snapshot.revision).toBe(1);
  expect(committedRevision).toBe(1);

  renderTarget.target.dispose?.();
});
