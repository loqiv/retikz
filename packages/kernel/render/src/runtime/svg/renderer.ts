import type { Scene } from '@retikz/core';
import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit } from '@retikz/reconciler';

import { hasSceneAnimations } from '../../_animation';
import type { AnimationControls } from '../../_animation';
import { recoverHydrationSetupFailure } from '../../_hydration';
import type { HydrationController } from '../../_hydration';
import { calculateDisplaySize, prepareRuntimeSceneContent } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgDocumentPlan } from '../../svg/document';
import { buildSvgDocumentPlan } from '../../svg/document';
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
import { RendererExecutor, RenderMode } from '../renderer';
import type { GroupedSvgWaapiElements, SvgAnimationControl, SvgAnimationState } from './animation';
import { createSvgAnimationState, groupSvgWaapiElements } from './animation';
import {
  createSvgElement,
  descriptorOwnedAttributes,
  descriptorOwnedStyles,
  isSvgSvgElement,
  MutationJournal,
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

/** 构建当前场景快照对应的完整 SVG 描述树与构建期结构计划 */
const buildDescriptorPlan = (scene: Scene, config: InputRenderRuntimeConfig, idPrefix: string): SvgDocumentPlan => {
  const size = calculateDisplaySize(scene.layout, config.width, config.height);
  const plan = buildSvgDocumentPlan(prepareRuntimeSceneContent(scene), {
    idPrefix,
    animate: config.animation?.enabled,
    snapshotAt: config.animation?.snapshotAt,
    ...(config.onWarn === undefined ? {} : { onWarn: config.onWarn }),
  });

  return {
    ...plan,
    document: {
      ...plan.document,
      attrs: {
        ...plan.document.attrs,
        width: size.width,
        height: size.height,
      },
    },
  };
};

/** 维护 SVG 渲染器的 DOM 身份索引、属性归属、水合与动画事务生命周期 */
class SvgRenderer {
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
              journal.reconcileElement(element, descriptor, { reconcileChildren });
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
    const documentPlan =
      entityPatch === undefined ? buildDescriptorPlan(snapshot.scene, config, this.options.idPrefix) : undefined;
    const isInitialMount = this.committed.snapshot === undefined;
    let initialTree:
      | {
          root: SVGSVGElement;
          elements: SceneIdentityMap<SVGElement>;
          idIndex: SvgIdIndex;
          targetIndex: SvgTargetIndex;
        }
      | undefined;
    if (documentPlan !== undefined) {
      if (documentPlan.document.tag !== 'svg') {
        throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
      }
      if (isInitialMount && !this.host.hasChildNodes()) {
        const stagedHost = createSvgElement(this.host.ownerDocument, documentPlan.document);
        if (!isSvgSvgElement(stagedHost, this.host)) {
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'SVG full descriptor root is invalid');
        }

        const { elements, idIndex, targetIndex } = buildFullElementIndex(stagedHost, documentPlan, snapshot, this.host);
        initialTree = { root: stagedHost, elements, idIndex, targetIndex };
      }
    }

    const previous: CommittedSvgState = { ...this.committed };
    const nextOwnedAttributes =
      documentPlan === undefined ? this.committed.ownedAttributes : descriptorOwnedAttributes(documentPlan.document);
    const nextOwnedStyles =
      documentPlan === undefined ? this.committed.ownedStyles : descriptorOwnedStyles(documentPlan.document);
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
        } else if (initialTree !== undefined && documentPlan !== undefined && !this.host.hasChildNodes()) {
          // 空宿主首挂直接接入准备好的子树；根身份已绑定真实宿主
          const { root, elements, idIndex, targetIndex } = initialTree;
          journal.reconcileElement(this.host, documentPlan.document, {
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
        } else if (documentPlan !== undefined) {
          if (previous.snapshot !== undefined) {
            reconcileFullIdentityDocument({
              host: this.host,
              plan: documentPlan,
              snapshot,
              currentElements: this.committed.elements,
              journal,
              previouslyOwnedAttributes: previous.ownedAttributes,
              previouslyOwnedStyles: previous.ownedStyles,
            });
          } else {
            journal.reconcileElement(this.host, documentPlan.document, {
              preserveExternalAttributes: true,
              previouslyOwnedAttributes: previous.ownedAttributes,
              previouslyOwnedStyles: previous.ownedStyles,
            });
          }

          const indexed = buildFullElementIndex(this.host, documentPlan, snapshot);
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

/** 创建 SVG 渲染执行器 */
export const createSvgRenderer = (host: SVGSVGElement, options: SvgRendererOptions): RendererExecutor => {
  const renderer = new SvgRenderer(host, options);

  return new RendererExecutor(
    (message, snapshot, config, frame) =>
      renderer.prepare(message.kind === 'patch' ? message : undefined, snapshot, config, frame),
    () => renderer.read(),
    () => renderer.dispose(),
  );
};
