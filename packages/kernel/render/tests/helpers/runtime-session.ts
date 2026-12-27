import type { IRScene, ScenePrimitive } from '@retikz/core';
import { comparePropertyPaths, readPropertyPath } from '@retikz/foundation';
import { SceneReconciler } from '@retikz/reconciler';
import type { ReconcilerCommitTarget, SceneCommit, SceneOutputPatch, SceneRootPatch } from '@retikz/reconciler';

import type { InputRenderRuntimeConfig, RenderMode, SceneRuntimeSnapshot } from '../../src';
import { createRenderTarget } from '../../src';
import type { AnimationControls } from '../../src/_animation';
import type { DisposableCleanupQueue } from '../../src/_runtime';
import { RenderSceneFrame } from '../../src/_runtime/frame';
import { bindWaapiDescriptorHandle } from '../../src/svg/runtime/animation/waapi';
import { SvgIdIndex } from '../../src/svg/runtime/state';

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export const bindWaapiDescriptors = (
  root: Element,
  cleanupQueue?: DisposableCleanupQueue<AnimationControls>,
): AnimationControls =>
  bindWaapiDescriptorHandle(
    [...(root.matches('[data-retikz-anim]') ? [root] : []), ...root.querySelectorAll('[data-retikz-anim]')],
    () => true,
    { idIndex: SvgIdIndex.collect(root), cleanupQueue },
  ).controls;

export const snapshotMessage = (snapshot: SceneRuntimeSnapshot): Extract<SceneCommit, { kind: 'snapshot' }> => ({
  kind: 'snapshot',
  revision: snapshot.revision,
  scene: snapshot.scene,
  identities: [...snapshot.topology]
    .sort((a, b) => comparePropertyPaths(a.primitivePath, b.primitivePath))
    .map(({ identity, semanticOwner }) => ({ identity, semanticOwner })),
});

export const updatePrimitive = (
  identity: SceneRuntimeSnapshot['root'],
  semanticOwner: SceneRuntimeSnapshot['root'],
  primitive: ScenePrimitive,
): SceneOutputPatch => {
  if (primitive.type !== 'group') return { kind: 'update', identity, semanticOwner, primitive };
  const { children: _children, ...own } = primitive;
  return { kind: 'update', identity, semanticOwner, primitive: own };
};

export const scene = (fill: string, reversed = false): IRScene => {
  const children: IRScene['children'] = [
    {
      type: 'node',
      id: 'node-a',
      position: [0, 0],
      text: 'A',
      style: { fill },
    },
    {
      type: 'node',
      id: 'node-b',
      position: [80, 0],
      text: 'B',
      style: { fill: '#3b82f6' },
    },
  ];
  return { version: 1, type: 'scene', children: reversed ? [...children].reverse() : children };
};

export const animatedScene = (
  fill: string,
  trigger: 'manual' | 'visible' | Readonly<{ onEvent: string }>,
): IRScene => ({
  version: 1,
  type: 'scene',
  children: [
    {
      type: 'node',
      id: 'node-a',
      position: [0, 0],
      text: 'A',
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
      style: { fill },
    },
  ],
});

/** 同时包含 visible 与 autoplay track 的 Canvas lifecycle 场景 */
export const canvasLifecycleScene = (duration: number): IRScene => ({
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
          duration,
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
          duration,
        },
      ],
    },
  ],
});

export const createSession = (
  backend: RenderMode,
  host: SVGSVGElement | HTMLCanvasElement,
  options: Readonly<{
    config?: InputRenderRuntimeConfig;
    ir?: IRScene;
    probe?: ReconcilerCommitTarget;
    useAmbientDevicePixelRatio?: boolean;
  }> = {},
) => {
  let config: InputRenderRuntimeConfig = options.config ?? {};
  const handle =
    backend === 'svg'
      ? createRenderTarget({
          backend,
          host: host as SVGSVGElement,
          options: {
            idPrefix: 'builtin-test',
          },
          configuration: () => config,
        })
      : createRenderTarget({
          backend,
          host: host as HTMLCanvasElement,
          options: options.useAmbientDevicePixelRatio === true ? {} : { devicePixelRatio: 1 },
          configuration: () => config,
        });
  const target: ReconcilerCommitTarget = {
    prepare: candidate => {
      const render = handle.target.prepare(candidate);
      let probe;
      try {
        probe = options.probe?.prepare(candidate);
      } catch (cause) {
        render.rollback();
        render.dispose();
        throw cause;
      }
      return {
        commit: () => {
          render.commit();
          probe?.commit();
        },
        rollback: () => {
          try {
            probe?.rollback();
          } finally {
            render.rollback();
          }
        },
        dispose: () => {
          try {
            probe?.dispose();
          } finally {
            render.dispose();
          }
        },
      };
    },
    dispose: () => handle.target.dispose?.(),
  };
  const session = Object.assign(
    new SceneReconciler({ onWarn: () => undefined }, { shouldCaptureProvenance: true, target }),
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
  session.mount(options.ir ?? scene('#ef4444'));

  return { handle, session };
};

const captureSnapshot = (source: IRScene, revision: number): SceneRuntimeSnapshot => {
  let snapshot: SceneRuntimeSnapshot | undefined;
  const frame = new RenderSceneFrame();
  const reconciler = new SceneReconciler(
    {},
    {
      target: {
        prepare: commit => {
          const prepared = frame.prepare({ ...commit, revision });
          return {
            commit: () => {
              prepared.commit();
              snapshot = prepared.snapshot;
            },
            rollback: () => prepared.rollback(),
            dispose: () => undefined,
          };
        },
      },
    },
  );
  try {
    reconciler.mount(source);
  } finally {
    reconciler.dispose();
  }
  if (snapshot === undefined) throw new Error('Missing snapshot');
  return snapshot;
};

/** 编译一对固定 Runtime snapshot 与 canonical Patch，供内置 renderer 黑盒测试 */
export const createCorePair = (currentSource: IRScene, nextSource: IRScene) => {
  const [current, next] = [currentSource, nextSource].map((source, revision) => captureSnapshot(source, revision));
  // Renderer 的 entity patch 测试显式构造固定拓扑更新，不依赖编译器 diff 策略
  const patches: Array<SceneOutputPatch> = [];
  for (const [index, node] of next.topology.entries()) {
    const primitive = readPropertyPath(next.scene, node.primitivePath) as ScenePrimitive;
    const prior = current.topology.at(index);
    if (!prior || JSON.stringify(prior.identity) !== JSON.stringify(node.identity)) continue;
    const previous = readPropertyPath(current.scene, prior.primitivePath) as ScenePrimitive;
    if (JSON.stringify(previous) !== JSON.stringify(primitive))
      patches.push(updatePrimitive(node.identity, node.semanticOwner, primitive));
  }
  const layoutChanged = JSON.stringify(current.scene.layout) !== JSON.stringify(next.scene.layout);
  const resourcesChanged = JSON.stringify(current.scene.resources) !== JSON.stringify(next.scene.resources);
  const animationsChanged = JSON.stringify(current.scene.animations) !== JSON.stringify(next.scene.animations);
  const root: SceneRootPatch | undefined =
    layoutChanged || resourcesChanged || animationsChanged
      ? {
          ...(layoutChanged ? { layout: next.scene.layout } : {}),
          ...(resourcesChanged ? { resources: next.scene.resources } : {}),
          ...(animationsChanged ? { animations: next.scene.animations } : {}),
        }
      : undefined;
  const patch = {
    kind: 'patch' as const,
    baseRevision: current.revision,
    revision: next.revision,
    patches,
    ...(root ? { root } : {}),
  };
  return {
    current,
    next,
    patch: JSON.stringify(current.topology) === JSON.stringify(next.topology) ? patch : snapshotMessage(next),
  };
};
