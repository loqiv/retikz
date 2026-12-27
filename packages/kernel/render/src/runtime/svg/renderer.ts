import type { Scene } from '@retikz/core';
import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit } from '@retikz/reconciler';

import { hasSceneAnimations } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import { recoverHydrationSetupFailure } from '../../_hydration';
import type { HydrationController } from '../../_hydration';
import { calculateDisplaySize, prepareRuntimeSceneContent } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgNode } from '../../svg';
import { buildSvgDocument } from '../../svg';
import {
  applyRuntimeHydration,
  diffCommitAnimations,
  DisposableCleanupQueue,
  EMPTY_HYDRATION_UPDATE,
  runBestEffortCleanup,
  SceneIdentityMap,
} from '../_shared';
import type {
  InputRenderRuntimeConfig,
  PreparedSceneFrame,
  RuntimeHydrationBinding,
  SceneRuntimeSnapshot,
} from '../_shared';
import type { RendererReceipt, SvgRendererOptions } from '../renderer';
import { RendererExecutor, RenderMode, RenderMountMode } from '../renderer';
import type { GroupedSvgWaapiElements, SvgAnimationControl, SvgAnimationState } from './animation';
import { createSvgAnimationState, groupSvgWaapiElements } from './animation';
import {
  createSvgElement,
  descriptorOwnedAttributes,
  descriptorOwnedStyles,
  doesDescriptorMatchElement,
  isSvgSvgElement,
  MutationJournal,
  reconcileElement,
} from './dom';
import { SvgHydrationBinding } from './hydration';
import { SvgIdIndex } from './id-index';
import type { ScenePatch } from './patch';
import {
  applyEntityPatchPlan,
  canApplyEntityPatch,
  canUseEntityPatch,
  markSimpleScene,
  prepareEntityPatchPlan,
  preparePureAttributeUpdates,
} from './patch';
import { reconcileFullIdentityDocument } from './subtree';
import { buildFullElementIndex } from './subtree-index';
import { SvgTargetIndex } from './target-index';

type CommittedSvgState = {
  snapshot: SceneRuntimeSnapshot | undefined;
  animation: SvgAnimationState | undefined;
  hydration: HydrationController | undefined;
  hydrationBinding: RuntimeHydrationBinding | undefined;
  ownedAttributes: Set<string>;
  ownedStyles: Set<string>;
  elements: SceneIdentityMap<SVGElement>;
  idIndex: SvgIdIndex;
  targetIndex: SvgTargetIndex;
  config: InputRenderRuntimeConfig | undefined;
};

/** 构建当前场景快照对应的完整 SVG 描述树 */
const buildDescriptor = (scene: Scene, config: InputRenderRuntimeConfig, idPrefix: string): SvgNode => {
  const size = calculateDisplaySize(scene.layout, config.width, config.height);
  const document = buildSvgDocument(prepareRuntimeSceneContent(scene), {
    idPrefix,
    animate: config.animation?.enabled,
    snapshotAt: config.animation?.snapshotAt,
    ...(config.onWarn === undefined ? {} : { onWarn: config.onWarn }),
  });

  return {
    ...document,
    attrs: {
      ...document.attrs,
      width: size.width,
      height: size.height,
    },
  };
};

/** 维护内置 SVG 渲染器的 DOM 身份索引、属性归属、水合与动画事务生命周期 */
class BuiltinSvgRenderer {
  private readonly committed: CommittedSvgState = {
    snapshot: undefined,
    animation: undefined,
    hydration: undefined,
    hydrationBinding: undefined,
    ownedAttributes: new Set<string>(),
    ownedStyles: new Set<string>(),
    elements: new SceneIdentityMap<SVGElement>(),
    idIndex: new SvgIdIndex(),
    targetIndex: new SvgTargetIndex(),
    config: undefined,
  };
  private readonly candidateHydrationCleanup = new DisposableCleanupQueue<HydrationController>();
  private readonly candidateAnimationCleanup = new DisposableCleanupQueue<AnimationControls>();

  constructor(
    private readonly host: SVGSVGElement,
    private readonly options: SvgRendererOptions,
  ) {}

  /** 准备一次全量对账或实体补丁提交，返回原子 commit / rollback / dispose 事务句柄 */
  prepare(
    patch: ScenePatch | undefined,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
    frame: Pick<PreparedSceneFrame, 'visitChanges'>,
  ): ReconcilerPreparedCommit {
    if (
      patch &&
      !patch.patches.length &&
      !patch.root &&
      this.committed.snapshot &&
      isObjectPropertiesEqual(config, this.committed.config, { depth: 5 })
    ) {
      const before = this.committed.snapshot;
      return {
        commit: () => {
          this.committed.snapshot = snapshot;
        },
        rollback: () => {
          this.committed.snapshot = before;
        },
        dispose: () => undefined,
      };
    }

    // 局部属性变化且没有资源或动画需要重建时，仅访问补丁指定的宿主（含带回调场景，零 DOM 监听变更与零全树扫描）
    if (
      patch &&
      patch.patches.length &&
      !patch.root &&
      this.committed.snapshot &&
      !this.committed.animation &&
      this.committed.config &&
      isObjectPropertiesEqual(this.committed.config, config, { depth: 5 }) &&
      canUseEntityPatch(this.committed.snapshot.scene)
    ) {
      const updates = preparePureAttributeUpdates({
        host: this.host,
        patch,
        snapshot,
        config,
        options: this.options,
        currentElements: this.committed.elements,
      });
      if (updates !== undefined) {
        const before = this.committed.snapshot;
        const beforeBinding = this.committed.hydrationBinding;
        const beforeHydration = this.committed.hydration;
        const journal = new MutationJournal();
        let hydrationApplied = false;
        return {
          commit: () => {
            for (const { element, descriptor, reconcileChildren, targetMeta } of updates) {
              const previousId = element.getAttribute('data-retikz-id');
              reconcileElement(element, descriptor, journal, { reconcileChildren });
              this.committed.idIndex.updateElement(
                element,
                previousId,
                element,
                element.getAttribute('data-retikz-id'),
                journal,
              );
              this.committed.targetIndex.updateElement(element, element, targetMeta, journal);
            }
            let nextBinding = beforeBinding;
            if (beforeBinding !== undefined) {
              nextBinding = SvgHydrationBinding.create({
                host: this.host,
                snapshot,
                config,
                elements: this.committed.elements,
                idIndex: this.committed.idIndex,
                targetIndex: this.committed.targetIndex,
                hasAnimations: false,
                reusableHandlers: beforeBinding.handlers,
              });
              hydrationApplied = true;
              try {
                applyRuntimeHydration(beforeHydration, this.host, nextBinding, RenderMode.Svg);
              } catch (cause) {
                const setupFailure = recoverHydrationSetupFailure(cause);
                if (setupFailure !== undefined) throw setupFailure.cause;
                throw cause;
              }
            }
            this.committed.snapshot = snapshot;
            this.committed.hydrationBinding = nextBinding;
            markSimpleScene(snapshot.scene);
          },
          rollback: () => {
            runBestEffortCleanup([
              () => journal.rollback(),
              () => {
                this.committed.snapshot = before;
                this.committed.hydrationBinding = beforeBinding;
              },
              () => {
                if (!hydrationApplied || beforeHydration === undefined) return;
                try {
                  beforeHydration.update(beforeBinding ?? EMPTY_HYDRATION_UPDATE);
                } catch (cause) {
                  const setupFailure = recoverHydrationSetupFailure(cause);
                  if (setupFailure !== undefined) throw setupFailure.cause;
                  throw cause;
                }
              },
            ]);
          },
          dispose: () => undefined,
        };
      }
    }

    const entityPatch =
      isJsonStructurallyEqual(config.animation, this.committed.config?.animation) &&
      config.width === this.committed.config?.width &&
      config.height === this.committed.config?.height &&
      canApplyEntityPatch(this.committed.snapshot?.scene, patch, snapshot.scene)
        ? patch
        : undefined;
    const descriptor =
      entityPatch === undefined ? buildDescriptor(snapshot.scene, config, this.options.idPrefix) : undefined;
    const isInitialMount = this.committed.snapshot === undefined;
    const mountMode = this.options.mountMode ?? RenderMountMode.Create;
    let initialTree:
      | {
          root: SVGSVGElement;
          elements: SceneIdentityMap<SVGElement>;
          idIndex: SvgIdIndex;
          targetIndex: SvgTargetIndex;
        }
      | undefined;
    if (descriptor !== undefined) {
      if (descriptor.tag !== 'svg') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
      }
      if (isInitialMount && mountMode === RenderMountMode.Create && !this.host.hasChildNodes()) {
        const stagedHost = createSvgElement(this.host.ownerDocument, descriptor);
        if (!isSvgSvgElement(stagedHost, this.host)) {
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
        }

        const { elements, idIndex, targetIndex } = buildFullElementIndex(
          stagedHost,
          descriptor,
          snapshot,
          config,
          this.host,
        );
        initialTree = { root: stagedHost, elements, idIndex, targetIndex };
      }
    }

    const canAdopt =
      isInitialMount &&
      mountMode === RenderMountMode.Adopt &&
      descriptor !== undefined &&
      doesDescriptorMatchElement(this.host, descriptor, true);
    const replaceAdoptedSeed =
      isInitialMount && mountMode === RenderMountMode.Adopt && descriptor !== undefined && !canAdopt;
    const previous: CommittedSvgState = { ...this.committed };
    const nextOwnedAttributes =
      descriptor === undefined ? this.committed.ownedAttributes : descriptorOwnedAttributes(descriptor);
    const nextOwnedStyles = descriptor === undefined ? this.committed.ownedStyles : descriptorOwnedStyles(descriptor);
    const entityPlan =
      entityPatch === undefined
        ? undefined
        : prepareEntityPatchPlan({
            host: this.host,
            patch: entityPatch,
            snapshot,
            config,
            options: this.options,
            currentElements: this.committed.elements,
            frame,
          });

    let animation: SvgAnimationState | undefined;
    let animationTransition:
      | Readonly<{ created: ReadonlyArray<SvgAnimationControl>; retired: ReadonlyArray<SvgAnimationControl> }>
      | undefined;
    let deactivatedPreviousAnimation: SvgAnimationState | undefined;
    const suspendedAnimation: Array<{ control: SvgAnimationControl; resume?: () => void }> = [];
    let hydration: HydrationController | undefined;
    let hydrationBinding: RuntimeHydrationBinding | undefined;

    const disposeCandidateHydration = (): void => {
      if (previous.hydration !== undefined) return;
      const candidate = hydration;
      if (candidate === undefined) return;

      this.candidateHydrationCleanup.dispose(candidate);
      hydration = undefined;
    };

    let journal: MutationJournal | undefined;
    let committed = false;
    let rolledBack = false;
    let hydrationApplied = false;
    const replaceScene = patch === undefined;
    const preserveAnimation =
      !replaceScene && isJsonStructurallyEqual(this.committed.config?.animation, config.animation);

    return {
      commit: () => {
        journal = new MutationJournal();
        if (entityPlan !== undefined) {
          applyEntityPatchPlan(entityPlan, journal, this.committed.idIndex, this.committed.targetIndex);
        } else if (initialTree !== undefined && descriptor !== undefined && !this.host.hasChildNodes()) {
          // 空宿主首挂直接接入准备好的子树；根身份已绑定真实宿主
          const { root, elements, idIndex, targetIndex } = initialTree;
          reconcileElement(this.host, descriptor, journal, {
            preserveExternalAttributes: true,
            previouslyOwnedAttributes: previous.ownedAttributes,
            previouslyOwnedStyles: previous.ownedStyles,
            reconcileChildren: false,
          });
          while (root.firstChild !== null) {
            const child = root.firstChild;
            journal.mutate(
              () => this.host.appendChild(child),
              () => root.prepend(child),
            );
          }
          this.committed.elements = elements;
          this.committed.idIndex = idIndex;
          this.committed.targetIndex = targetIndex;
        } else if (!canAdopt && descriptor !== undefined) {
          if (replaceAdoptedSeed) {
            reconcileElement(this.host, { ...descriptor, children: [] }, journal, {
              preserveExternalAttributes: true,
              previouslyOwnedAttributes: previous.ownedAttributes,
              previouslyOwnedStyles: previous.ownedStyles,
            });

            for (const child of descriptor.children ?? []) {
              const node =
                typeof child === 'string'
                  ? this.host.ownerDocument.createTextNode(child)
                  : createSvgElement(this.host.ownerDocument, child);
              journal.mutate(
                () => this.host.appendChild(node),
                () => node.remove(),
              );
            }
          } else if (previous.snapshot !== undefined) {
            reconcileFullIdentityDocument({
              host: this.host,
              descriptor,
              snapshot,
              config,
              currentElements: this.committed.elements,
              journal,
              previouslyOwnedAttributes: previous.ownedAttributes,
              previouslyOwnedStyles: previous.ownedStyles,
            });
          } else {
            reconcileElement(this.host, descriptor, journal, {
              preserveExternalAttributes: true,
              previouslyOwnedAttributes: previous.ownedAttributes,
              previouslyOwnedStyles: previous.ownedStyles,
            });
          }

          const indexed = buildFullElementIndex(this.host, descriptor, snapshot, config);
          this.committed.elements = indexed.elements;
          this.committed.idIndex = indexed.idIndex;
          this.committed.targetIndex = indexed.targetIndex;
        } else if (descriptor !== undefined) {
          const indexed = buildFullElementIndex(this.host, descriptor, snapshot, config);
          this.committed.elements = indexed.elements;
          this.committed.idIndex = indexed.idIndex;
          this.committed.targetIndex = indexed.targetIndex;
        }

        // entityPatch 仅用于已证实无动画、无资源的简单场景，直接短路避免触发全树 visitSceneContent
        const sceneHasAnimations = entityPatch === undefined && hasSceneAnimations(snapshot.scene);
        let groupedWaapi: GroupedSvgWaapiElements | undefined;
        if (sceneHasAnimations && config.animation?.enabled !== false && config.animation?.snapshotAt === undefined) {
          const animationDiff = diffCommitAnimations(this.committed.snapshot?.scene, snapshot.scene, patch, frame);
          groupedWaapi = groupSvgWaapiElements(this.host, snapshot.topology, this.committed.elements);
          const transition = createSvgAnimationState({
            host: this.host,
            snapshot,
            elements: this.committed.elements,
            idIndex: this.committed.idIndex,
            grouped: groupedWaapi,
            diff: animationDiff,
            previous: previous.animation,
            preserve: preserveAnimation,
            cleanupQueue: this.candidateAnimationCleanup,
          });
          animation = transition.state;
          animationTransition = transition;
        } else if (previous.animation !== undefined) {
          animationTransition = {
            created: [],
            retired: [
              ...(previous.animation.root === undefined ? [] : [previous.animation.root]),
              ...previous.animation.bindings,
            ],
          };
        }

        hydrationBinding = SvgHydrationBinding.create({
          host: this.host,
          snapshot,
          config,
          elements: this.committed.elements,
          idIndex: this.committed.idIndex,
          targetIndex: this.committed.targetIndex,
          hasAnimations: sceneHasAnimations,
          groupedWaapi,
        });
        hydrationApplied = true;

        try {
          hydration = applyRuntimeHydration(previous.hydration, this.host, hydrationBinding, RenderMode.Svg);
        } catch (cause) {
          const setupFailure = recoverHydrationSetupFailure(cause);
          if (setupFailure !== undefined) {
            hydration = setupFailure.controller;
            throw setupFailure.cause;
          }

          throw cause;
        }

        for (const control of animationTransition?.retired ?? []) {
          if (!control.gate.enabled) continue;
          // 先登记恢复条目再关闭 gate，确保 prepareSuspend() 读取 playState 抛错时 rollback 仍会重新打开 gate
          const entry: { control: SvgAnimationControl; resume?: () => void } = { control };
          suspendedAnimation.push(entry);
          control.gate.enabled = false;
          const suspension = control.prepareSuspend();
          entry.resume = suspension.resume;
          suspension.pause();
        }

        if (previous.animation !== undefined && previous.animation !== animation) {
          deactivatedPreviousAnimation = previous.animation;
          previous.animation.setActive(false);
        }

        Object.assign(this.committed, {
          snapshot,
          hydration,
          hydrationBinding,
          animation,
          ownedAttributes: nextOwnedAttributes,
          ownedStyles: nextOwnedStyles,
          config,
        });
        committed = true;
      },
      rollback: () => {
        rolledBack = true;
        runBestEffortCleanup([
          disposeCandidateHydration,
          () => {
            if (animation !== undefined && animation !== previous.animation) animation.setActive(false);
          },
          ...(animationTransition?.created.map(control => () => control.controls.dispose()) ?? []),
          () => journal?.rollback(),
          ...suspendedAnimation.map(suspended => () => {
            suspended.control.gate.enabled = true;
            suspended.resume?.();
          }),
          () => {
            deactivatedPreviousAnimation?.setActive(true);
            deactivatedPreviousAnimation = undefined;
          },
          () => {
            Object.assign(this.committed, previous);
          },
          () => {
            if (!hydrationApplied || previous.hydration === undefined) return;

            try {
              previous.hydration.update(previous.hydrationBinding ?? EMPTY_HYDRATION_UPDATE);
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
    };
  }

  /** 读取最近已提交的修订号与动画控制器回执 */
  read(): RendererReceipt {
    if (this.committed.snapshot === undefined) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG renderer is not committed');
    }

    return Object.freeze({
      revision: this.committed.snapshot.revision,
      ...(this.committed.animation === undefined ? {} : { animation: this.committed.animation.controls }),
    });
  }

  /** 释放水合、动画、待重试队列并重置已提交索引 */
  dispose(): void {
    const { hydration, animation } = this.committed;
    runBestEffortCleanup([
      () => {
        hydration?.dispose();
        if (this.committed.hydration === hydration) {
          this.committed.hydration = undefined;
          this.committed.hydrationBinding = undefined;
        }
      },
      () => this.candidateHydrationCleanup.disposePending(),
      () => this.candidateAnimationCleanup.disposePending(),
      () => {
        animation?.controls.dispose();
        if (this.committed.animation === animation) this.committed.animation = undefined;
      },
      () => {
        this.committed.snapshot = undefined;
        this.committed.ownedAttributes = new Set();
        this.committed.ownedStyles = new Set();
        this.committed.elements = new SceneIdentityMap();
        this.committed.idIndex = new SvgIdIndex();
        this.committed.targetIndex = new SvgTargetIndex();
        this.committed.config = undefined;
      },
    ]);
  }
}

/** 创建内置 SVG 渲染执行器 */
export const createBuiltinSvgRenderer = (host: SVGSVGElement, options: SvgRendererOptions): RendererExecutor => {
  const renderer = new BuiltinSvgRenderer(host, options);

  return new RendererExecutor(
    (message, snapshot, config, frame) =>
      renderer.prepare(message.kind === 'patch' ? message : undefined, snapshot, config, frame),
    () => renderer.read(),
    () => renderer.dispose(),
  );
};
