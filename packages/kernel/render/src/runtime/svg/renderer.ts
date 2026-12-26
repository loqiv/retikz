import type { ReconcilerPreparedCommit } from '@retikz/reconciler';

import { hasSceneAnimations } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import { recoverHydrationSetupFailure } from '../../_hydration';
import type { HydrationController } from '../../_hydration';
import { prepareRuntimeSceneContent } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import { buildSvgDocument } from '../../svg';
import type { InputRenderRuntimeConfig } from '../config';
import type { SvgRenderer, SvgRendererImmutableOptions } from '../renderer';
import { defineBuiltinRenderer } from '../renderer';
import { diffCommitAnimations } from '../runtime-options';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from '../scene-frame';
import {
  createDisposableCleanupQueue,
  createSceneIdentityMap,
  runBestEffortCleanup,
  isRuntimeStructurallyEqual,
} from '../shared';
import type { SceneIdentityMap } from '../shared';
import type { SvgAnimationControl, SvgAnimationState } from './animation';
import { createSvgAnimationState } from './animation';
import {
  createMutationJournal,
  createSvgElement,
  doesDescriptorMatchElement,
  descriptorOwnedAttributes,
  descriptorOwnedStyles,
  reconcileElement,
} from './dom';
import type { MutationJournal } from './dom';
import type { SvgHydrationBinding } from './hydration';
import { applySvgHydration, buildSvgHydrationBinding } from './hydration';
import type { ScenePatch } from './patch';
import {
  applyEntityPatchPlan,
  canApplyEntityPatch,
  canUseEntityPatch,
  doesPrimitiveNeedDerivedResource,
  hasPrimitiveAnimation,
  markSimpleScene,
  prepareEntityPatchPlan,
} from './patch';
import { reconcileFullIdentityDocument } from './subtree';
import { buildFullElementIndex, buildSubtreeDescriptor, svgPatchSubtree } from './subtree-index';

/** 构建当前场景快照对应的完整 SVG 描述树 */
const buildDescriptor = (
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  options: SvgRendererImmutableOptions,
): SvgNode =>
  buildSvgDocument(prepareRuntimeSceneContent(snapshot.scene), {
    idPrefix: options.idPrefix,
    animate: config.animation?.enabled,
    snapshotAt: config.animation?.snapshotAt,
  });

/** 创建内置 SVG 渲染器 */
export const createBuiltinSvgRenderer = (host: SVGSVGElement, options: SvgRendererImmutableOptions): SvgRenderer => {
  let currentSnapshot: SceneRuntimeSnapshot | undefined;
  let currentAnimation: SvgAnimationState | undefined;
  let currentHydration: HydrationController | undefined;
  let currentHydrationBinding: SvgHydrationBinding | undefined;
  let currentOwnedAttributes = new Set<string>();
  let currentOwnedStyles = new Set<string>();
  let currentElements = createSceneIdentityMap<SVGElement>([]);
  let currentAnimationConfig: InputRenderRuntimeConfig['animation'];
  let currentConfig: InputRenderRuntimeConfig | undefined;
  const candidateHydrationCleanup = createDisposableCleanupQueue<HydrationController>();
  const candidateAnimationCleanup = createDisposableCleanupQueue<AnimationControls>();

  const prepare = (
    patch: ScenePatch | undefined,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
    frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
    mode: 'create' | 'adopt' = 'create',
  ): ReconcilerPreparedCommit => {
    if (
      patch &&
      !patch.patches.length &&
      !patch.root &&
      currentSnapshot &&
      isRuntimeStructurallyEqual(config, currentConfig)
    ) {
      const before = currentSnapshot;
      return {
        commit: () => {
          currentSnapshot = snapshot;
        },
        rollback: () => {
          currentSnapshot = before;
        },
        dispose: () => undefined,
      };
    }
    // 局部属性变化且没有资源、动画或事件索引需要重建时，仅访问补丁指定的宿主
    if (
      patch &&
      patch.patches.length &&
      !patch.root &&
      currentSnapshot &&
      !currentAnimation &&
      !currentHydrationBinding &&
      currentConfig &&
      isRuntimeStructurallyEqual(currentConfig, config) &&
      canUseEntityPatch(currentSnapshot) &&
      patch.patches.every(item => item.kind === 'update')
    ) {
      const updates: Array<{ element: SVGElement; descriptor: SvgNode; reconcileChildren: boolean }> = [];
      for (const item of patch.patches) {
        const subtree = svgPatchSubtree(item);
        if (hasPrimitiveAnimation(subtree.primitive) || doesPrimitiveNeedDerivedResource(subtree.primitive)) break;
        const element = currentElements.get(item.identity);
        if (!element || !host.contains(element))
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG update target is missing');
        const descriptor = buildSubtreeDescriptor(snapshot, subtree, config, options);
        if (element.localName !== descriptor.tag) break;
        updates.push({ element, descriptor, reconcileChildren: item.primitive.type !== 'group' });
      }
      if (updates.length === patch.patches.length) {
        const before = currentSnapshot;
        const journal = createMutationJournal();
        return {
          commit: () => {
            for (const { element, descriptor, reconcileChildren } of updates)
              reconcileElement(element, descriptor, journal, { reconcileChildren });
            currentSnapshot = snapshot;
            markSimpleScene(snapshot.scene);
          },
          rollback: () => {
            try {
              journal.rollback();
            } finally {
              currentSnapshot = before;
            }
          },
          dispose: () => undefined,
        };
      }
    }
    const entityPatch =
      isRuntimeStructurallyEqual(config.animation, currentAnimationConfig) &&
      canApplyEntityPatch(currentSnapshot, patch, snapshot)
        ? patch
        : undefined;
    const descriptor = entityPatch === undefined ? buildDescriptor(snapshot, config, options) : undefined;
    let initialTree: { root: SVGSVGElement; elements: SceneIdentityMap<SVGElement> } | undefined;
    if (descriptor !== undefined) {
      if (descriptor.tag !== 'svg') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
      }
      if (currentSnapshot === undefined && mode === 'create' && !host.hasChildNodes()) {
        const stagedHost = createSvgElement(host.ownerDocument, descriptor);
        if (!(stagedHost instanceof host.ownerDocument.defaultView!.SVGSVGElement)) {
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
        }

        const elements = buildFullElementIndex(stagedHost, descriptor, snapshot, config, host);
        initialTree = { root: stagedHost, elements };
      }
    }

    const canAdopt = mode === 'adopt' && descriptor !== undefined && doesDescriptorMatchElement(host, descriptor, true);
    const replaceAdoptedSeed = mode === 'adopt' && descriptor !== undefined && !canAdopt;
    const previousSnapshot = currentSnapshot;
    const previousAnimation = currentAnimation;
    const previousHydration = currentHydration;
    const previousHydrationBinding = currentHydrationBinding;
    const previousOwnedAttributes = currentOwnedAttributes;
    const previousOwnedStyles = currentOwnedStyles;
    const previousElements = currentElements;
    const previousAnimationConfig = currentAnimationConfig;
    const previousConfig = currentConfig;
    const nextOwnedAttributes =
      descriptor === undefined ? currentOwnedAttributes : descriptorOwnedAttributes(descriptor);
    const nextOwnedStyles = descriptor === undefined ? currentOwnedStyles : descriptorOwnedStyles(descriptor);
    const entityPlan =
      entityPatch === undefined
        ? undefined
        : prepareEntityPatchPlan({ host, patch: entityPatch, snapshot, config, options, currentElements, frame });

    let animation: SvgAnimationState | undefined;
    let animationTransition:
      | Readonly<{ created: ReadonlyArray<SvgAnimationControl>; retired: ReadonlyArray<SvgAnimationControl> }>
      | undefined;
    const suspendedAnimation: Array<Readonly<{ control: SvgAnimationControl; resume: () => void }>> = [];
    let hydration: HydrationController | undefined;
    let hydrationBinding: SvgHydrationBinding | undefined;

    const disposeCandidateHydration = (): void => {
      if (previousHydration !== undefined) return;
      const candidate = hydration;
      if (candidate === undefined) return;

      candidateHydrationCleanup.dispose(candidate);
      hydration = undefined;
    };

    let journal: MutationJournal | undefined;
    let committed = false;
    let rolledBack = false;
    let hydrationApplied = false;
    const replaceScene = patch === undefined;
    const preserveAnimation = !replaceScene && isRuntimeStructurallyEqual(currentAnimationConfig, config.animation);

    return Object.freeze({
      commit: () => {
        journal = createMutationJournal();
        if (entityPlan !== undefined) {
          applyEntityPatchPlan(entityPlan, journal);
        } else if (initialTree !== undefined && descriptor !== undefined && !host.hasChildNodes()) {
          // 空宿主首挂直接接入准备好的子树；根身份已绑定真实宿主
          const { root, elements } = initialTree;
          reconcileElement(host, descriptor, journal, {
            preserveExternalAttributes: true,
            previouslyOwnedAttributes: previousOwnedAttributes,
            previouslyOwnedStyles: previousOwnedStyles,
            reconcileChildren: false,
          });
          while (root.firstChild !== null) {
            const child = root.firstChild;
            journal.mutate(
              () => host.appendChild(child),
              () => root.prepend(child),
            );
          }
          currentElements = elements;
        } else if (!canAdopt && descriptor !== undefined) {
          if (replaceAdoptedSeed) {
            reconcileElement(host, { ...descriptor, children: [] }, journal, {
              preserveExternalAttributes: true,
              previouslyOwnedAttributes: previousOwnedAttributes,
              previouslyOwnedStyles: previousOwnedStyles,
            });

            for (const child of descriptor.children ?? []) {
              const node =
                typeof child === 'string'
                  ? host.ownerDocument.createTextNode(child)
                  : createSvgElement(host.ownerDocument, child);
              journal.mutate(
                () => host.appendChild(node),
                () => node.remove(),
              );
            }
          } else if (previousSnapshot !== undefined) {
            reconcileFullIdentityDocument({
              host,
              descriptor,
              snapshot,
              config,
              currentElements,
              journal,
              previouslyOwnedAttributes: previousOwnedAttributes,
              previouslyOwnedStyles: previousOwnedStyles,
            });
          } else {
            reconcileElement(host, descriptor, journal, {
              preserveExternalAttributes: true,
              previouslyOwnedAttributes: previousOwnedAttributes,
              previouslyOwnedStyles: previousOwnedStyles,
            });
          }

          currentElements = buildFullElementIndex(host, descriptor, snapshot, config);
        } else if (descriptor !== undefined) {
          currentElements = buildFullElementIndex(host, descriptor, snapshot, config);
        }

        if (
          entityPatch === undefined &&
          config.animation?.enabled !== false &&
          config.animation?.snapshotAt === undefined &&
          hasSceneAnimations(snapshot.scene)
        ) {
          const animationDiff = diffCommitAnimations(currentSnapshot, snapshot, patch, frame);
          const transition = createSvgAnimationState({
            host,
            snapshot,
            elements: currentElements,
            diff: animationDiff,
            previous: previousAnimation,
            preserve: preserveAnimation,
            cleanupQueue: candidateAnimationCleanup,
          });
          animation = transition.state;
          animationTransition = transition;
        } else if (previousAnimation !== undefined) {
          animationTransition = Object.freeze({
            created: Object.freeze([]),
            retired: Object.freeze([
              ...(previousAnimation.root === undefined ? [] : [previousAnimation.root]),
              ...previousAnimation.bindings,
            ]),
          });
        }

        hydrationBinding = buildSvgHydrationBinding(host, snapshot, config, currentElements);
        hydrationApplied = true;

        try {
          hydration = applySvgHydration(previousHydration, host, hydrationBinding);
        } catch (cause) {
          const setupFailure = recoverHydrationSetupFailure(cause);
          if (setupFailure !== undefined) {
            hydration = setupFailure.controller;
            throw setupFailure.cause;
          }

          throw cause;
        }

        for (const control of animationTransition?.retired ?? []) {
          control.gate.enabled = false;
          const suspension = control.prepareSuspend();
          // 在 pause 前登记 resume，即使 pause 中途抛错也能于 rollback 恢复原运行动画并重新开 gate
          suspendedAnimation.push(Object.freeze({ control, resume: suspension.resume }));
          suspension.pause();
        }

        currentSnapshot = snapshot;
        currentHydration = hydration;
        currentHydrationBinding = hydrationBinding;
        currentAnimation = animation;
        currentOwnedAttributes = nextOwnedAttributes;
        currentOwnedStyles = nextOwnedStyles;
        currentAnimationConfig = config.animation;
        currentConfig = config;
        committed = true;
      },
      rollback: () => {
        rolledBack = true;
        runBestEffortCleanup([
          disposeCandidateHydration,
          ...(animationTransition?.created.map(control => () => control.controls.dispose()) ?? []),
          () => journal?.rollback(),
          ...suspendedAnimation.map(suspended => () => {
            suspended.control.gate.enabled = true;
            suspended.resume();
          }),
          () => {
            currentSnapshot = previousSnapshot;
            currentHydration = previousHydration;
            currentHydrationBinding = previousHydrationBinding;
            currentAnimation = previousAnimation;
            currentOwnedAttributes = previousOwnedAttributes;
            currentOwnedStyles = previousOwnedStyles;
            currentElements = previousElements;
            currentAnimationConfig = previousAnimationConfig;
            currentConfig = previousConfig;
          },
          () => {
            if (!hydrationApplied || previousHydration === undefined) return;

            try {
              previousHydration.update(previousHydrationBinding ?? { handlers: {} });
            } catch (cause) {
              const setupFailure = recoverHydrationSetupFailure(cause);
              if (setupFailure !== undefined) throw setupFailure.cause;
              throw cause;
            }
          },
        ]);
      },
      dispose: () => {
        runBestEffortCleanup([
          ...(rolledBack
            ? [
                () => {
                  disposeCandidateHydration();
                },
              ]
            : []),
          ...(committed && !rolledBack
            ? (animationTransition?.retired.map(control => () => control.controls.dispose()) ?? [])
            : []),
        ]);
      },
    });
  };

  return defineBuiltinRenderer(
    {
      backend: 'svg',
      host,
      capability: 'entity',
      read: () => {
        if (currentSnapshot === undefined)
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG renderer is not committed');

        return Object.freeze({
          revision: currentSnapshot.revision,
          ...(currentAnimation === undefined ? {} : { animation: currentAnimation.controls }),
        });
      },
      dispose: () => {
        const hydration = currentHydration;
        const animation = currentAnimation;
        runBestEffortCleanup([
          () => {
            hydration?.dispose();
            if (currentHydration === hydration) {
              currentHydration = undefined;
              currentHydrationBinding = undefined;
            }
          },
          () => candidateHydrationCleanup.disposePending(),
          () => {
            animation?.controls.dispose();
            if (currentAnimation === animation) currentAnimation = undefined;
          },
          () => candidateAnimationCleanup.disposePending(),
          () => {
            currentSnapshot = undefined;
            currentOwnedAttributes = new Set();
            currentOwnedStyles = new Set();
            currentElements = createSceneIdentityMap([]);
            currentAnimationConfig = undefined;
            currentConfig = undefined;
          },
        ]);
      },
    },
    (message, snapshot, config, mode, frame) =>
      prepare(message.kind === 'patch' ? message : undefined, snapshot, config, frame, mode),
  );
};
