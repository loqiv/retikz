import type { Scene } from '@retikz/core';
import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit } from '@retikz/reconciler';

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
} from '../_shared';
import type {
  InputRenderRuntimeConfig,
  PreparedSceneFrame,
  RuntimeHydrationBinding,
  SceneRuntimeSnapshot,
} from '../_shared';
import type { RendererReceipt, SvgRendererOptions } from '../renderer';
import { RendererExecutor, RenderMode } from '../renderer';
import type { SvgAnimationControl, SvgAnimationState } from './animation';
import { createSvgAnimationState } from './animation';
import { descriptorOwnedAttributes, descriptorOwnedStyles, MutationJournal } from './dom';
import { SvgHydrationBinding } from './hydration';
import type { MountedSvgDocumentPlan, PreparedAttributeUpdate, PreparedEntityPatchPlan, ScenePatch } from './reconcile';
import {
  applyEntityPatchPlan,
  applyPureAttributeUpdates,
  canApplyEntityPatch,
  canUseEntityPatch,
  markSimpleScene,
  mountDocumentPlan,
  prepareEntityPatchPlan,
  preparePureAttributeUpdates,
  reconcileDocumentPlan,
} from './reconcile';
import { SvgDomRegistry } from './state';

type CommittedSvgState = {
  snapshot: SceneRuntimeSnapshot | undefined;
  registry: SvgDomRegistry;
  animation: SvgAnimationState | undefined;
  hydration: HydrationController | undefined;
  hydrationBinding: RuntimeHydrationBinding | undefined;
  ownedAttributes: Set<string>;
  ownedStyles: Set<string>;
  config: InputRenderRuntimeConfig | undefined;
};

type InputFullOrPatchCommit = {
  patch: ScenePatch | undefined;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  frame: Pick<PreparedSceneFrame, 'visitChanges'>;
  documentPlan: SvgDocumentPlan | undefined;
  initialMount: MountedSvgDocumentPlan | undefined;
  entityPlan: PreparedEntityPatchPlan | undefined;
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

/** 维护 SVG 渲染器的事务编排、保留态切换、动画与水合生命周期 */
class SvgRenderer {
  private readonly committed: CommittedSvgState = {
    snapshot: undefined,
    registry: SvgDomRegistry.empty(),
    animation: undefined,
    hydration: undefined,
    hydrationBinding: undefined,
    ownedAttributes: new Set<string>(),
    ownedStyles: new Set<string>(),
    config: undefined,
  };
  private readonly candidateHydrationCleanup = new DisposableCleanupQueue<HydrationController>();
  private readonly candidateAnimationCleanup = new DisposableCleanupQueue<AnimationControls>();

  constructor(
    private readonly host: SVGSVGElement,
    private readonly options: SvgRendererOptions,
  ) {}

  /** 准备一次提交事务，按变更复杂度选择空补丁短路、纯水合更新、纯属性快路径、实体补丁或单趟全量对账 */
  prepare(
    patch: ScenePatch | undefined,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
    frame: Pick<PreparedSceneFrame, 'visitChanges'>,
  ): ReconcilerPreparedCommit {
    const configUnchanged =
      this.committed.config !== undefined && isObjectPropertiesEqual(this.committed.config, config, { depth: 5 });
    const visualConfigUnchanged =
      this.committed.config !== undefined &&
      this.committed.config.width === config.width &&
      this.committed.config.height === config.height &&
      isJsonStructurallyEqual(this.committed.config.animation, config.animation);

    // 1. 空补丁短路
    if (patch && !patch.patches.length && !patch.root && this.committed.snapshot) {
      if (configUnchanged) {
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

      // 1b. 仅水合/回调配置变更（视觉与动画配置不变）：零 DOM 与动画重建
      if (visualConfigUnchanged) {
        return this.prepareHydrationOnlyCommit(snapshot, config);
      }
    }

    // 2. 纯属性更新快路径（支持带回调场景，零 DOM 监听变更、零全树扫描）
    if (
      patch &&
      patch.patches.length &&
      !patch.root &&
      this.committed.snapshot &&
      !this.committed.animation &&
      configUnchanged &&
      canUseEntityPatch(this.committed.snapshot.scene)
    ) {
      const updates = preparePureAttributeUpdates({
        host: this.host,
        patch,
        currentElements: this.committed.registry.elements,
      });
      if (updates !== undefined) {
        return this.preparePureAttributeCommit(updates, snapshot, config);
      }
    }

    // 3. 实体级增量补丁 vs 全量单趟物化/对账
    const entityPatch =
      visualConfigUnchanged && canApplyEntityPatch(this.committed.snapshot?.scene, patch, snapshot.scene)
        ? patch
        : undefined;
    const documentPlan =
      entityPatch === undefined ? buildDescriptorPlan(snapshot.scene, config, this.options.idPrefix) : undefined;
    const initialMount =
      documentPlan !== undefined && this.committed.snapshot === undefined && !this.host.hasChildNodes()
        ? mountDocumentPlan(this.host, documentPlan, snapshot)
        : undefined;
    const entityPlan =
      entityPatch === undefined
        ? undefined
        : prepareEntityPatchPlan({
            host: this.host,
            patch: entityPatch,
            currentElements: this.committed.registry.elements,
            frame,
          });

    return this.prepareFullOrPatchCommit({
      patch,
      snapshot,
      config,
      frame,
      documentPlan,
      initialMount,
      entityPlan,
    });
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

  /** 释放水合、动画、待重试队列并重置已提交保留态 */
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
        this.committed.registry = SvgDomRegistry.empty();
        this.committed.ownedAttributes = new Set();
        this.committed.ownedStyles = new Set();
        this.committed.config = undefined;
      },
    ]);
  }

  private prepareHydrationOnlyCommit(
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
  ): ReconcilerPreparedCommit {
    const previousSnapshot = this.committed.snapshot;
    const previousHydration = this.committed.hydration;
    const previousBinding = this.committed.hydrationBinding;
    const previousConfig = this.committed.config;
    const reusableHandlers =
      previousBinding !== undefined &&
      isObjectPropertiesEqual(previousConfig?.handlerContributions, config.handlerContributions, { depth: 4 })
        ? previousBinding.handlers
        : undefined;

    let hydration: HydrationController | undefined;
    let hydrationApplied = false;
    let rolledBack = false;

    const disposeCandidateHydration = (): void => {
      if (previousHydration !== undefined || hydration === undefined) return;
      const candidate = hydration;
      this.candidateHydrationCleanup.dispose(candidate);
      hydration = undefined;
    };

    return {
      commit: () => {
        const nextBinding = SvgHydrationBinding.create({
          host: this.host,
          snapshot,
          config,
          registry: this.committed.registry,
          reusableHandlers,
        });
        hydrationApplied = true;
        hydration = this.applyHydrationWithRecovery(previousHydration, nextBinding, controller => {
          hydration = controller;
        });
        this.committed.snapshot = snapshot;
        this.committed.hydration = hydration;
        this.committed.hydrationBinding = nextBinding;
        this.committed.config = config;
      },
      rollback: () => {
        rolledBack = true;
        runBestEffortCleanup([
          disposeCandidateHydration,
          () => {
            this.committed.snapshot = previousSnapshot;
            this.committed.hydration = previousHydration;
            this.committed.hydrationBinding = previousBinding;
            this.committed.config = previousConfig;
          },
          () => {
            if (!hydrationApplied || previousHydration === undefined) return;
            this.restoreHydrationOrThrow(previousHydration, previousBinding);
          },
        ]);
      },
      dispose: () => {
        if (rolledBack) disposeCandidateHydration();
      },
    };
  }

  private preparePureAttributeCommit(
    updates: ReadonlyArray<PreparedAttributeUpdate>,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
  ): ReconcilerPreparedCommit {
    const before = this.committed.snapshot;
    const beforeBinding = this.committed.hydrationBinding;
    const beforeHydration = this.committed.hydration;
    const journal = new MutationJournal();
    let hydrationApplied = false;

    return {
      commit: () => {
        applyPureAttributeUpdates(updates, journal, this.committed.registry);
        let nextBinding = beforeBinding;
        if (beforeBinding !== undefined) {
          nextBinding = SvgHydrationBinding.create({
            host: this.host,
            snapshot,
            config,
            registry: this.committed.registry,
            reusableHandlers: beforeBinding.handlers,
          });
          hydrationApplied = true;
          this.applyHydrationWithRecovery(beforeHydration, nextBinding);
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
            this.restoreHydrationOrThrow(beforeHydration, beforeBinding);
          },
        ]);
      },
      dispose: () => undefined,
    };
  }

  private prepareFullOrPatchCommit(input: InputFullOrPatchCommit): ReconcilerPreparedCommit {
    const { patch, snapshot, config, frame, documentPlan, initialMount, entityPlan } = input;
    const previous: CommittedSvgState = { ...this.committed };
    const nextOwnedAttributes =
      documentPlan === undefined ? previous.ownedAttributes : descriptorOwnedAttributes(documentPlan.document);
    const nextOwnedStyles =
      documentPlan === undefined ? previous.ownedStyles : descriptorOwnedStyles(documentPlan.document);
    const preserveAnimation =
      patch !== undefined && isJsonStructurallyEqual(previous.config?.animation, config.animation);
    const reusableHandlers =
      previous.hydrationBinding !== undefined &&
      isObjectPropertiesEqual(previous.config?.handlerContributions, config.handlerContributions, { depth: 4 })
        ? previous.hydrationBinding.handlers
        : undefined;

    let journal: MutationJournal | undefined;
    let animation: SvgAnimationState | undefined;
    let animationTransition:
      | Readonly<{ created: ReadonlyArray<SvgAnimationControl>; retired: ReadonlyArray<SvgAnimationControl> }>
      | undefined;
    let deactivatedPreviousAnimation: SvgAnimationState | undefined;
    const suspendedAnimation: Array<{ control: SvgAnimationControl; resume?: () => void }> = [];
    let hydration: HydrationController | undefined;
    let hydrationBinding: RuntimeHydrationBinding | undefined;
    let committed = false;
    let rolledBack = false;
    let hydrationApplied = false;

    const disposeCandidateHydration = (): void => {
      if (previous.hydration !== undefined || hydration === undefined) return;
      const candidate = hydration;
      this.candidateHydrationCleanup.dispose(candidate);
      hydration = undefined;
    };

    return {
      commit: () => {
        journal = new MutationJournal();
        let nextRegistry = previous.registry;

        if (entityPlan !== undefined) {
          applyEntityPatchPlan(entityPlan, journal, nextRegistry);
        } else if (initialMount !== undefined && documentPlan !== undefined && !this.host.hasChildNodes()) {
          // 空宿主首挂直接接入单趟物化好的子树与保留态
          journal.reconcileElement(this.host, documentPlan.document, {
            preserveExternalAttributes: true,
            previouslyOwnedAttributes: previous.ownedAttributes,
            previouslyOwnedStyles: previous.ownedStyles,
            reconcileChildren: false,
          });
          while (initialMount.root.firstChild !== null) {
            const child = initialMount.root.firstChild;
            journal.mutate(
              () => this.host.appendChild(child),
              () => initialMount.root.prepend(child),
            );
          }
          nextRegistry = initialMount.registry;
        } else if (documentPlan !== undefined) {
          nextRegistry = reconcileDocumentPlan({
            host: this.host,
            plan: documentPlan,
            snapshot,
            previousRegistry: previous.snapshot === undefined ? undefined : previous.registry,
            journal,
            previouslyOwnedAttributes: previous.ownedAttributes,
            previouslyOwnedStyles: previous.ownedStyles,
          });
        }

        if (documentPlan?.hasAnimations) {
          const animationDiff = diffCommitAnimations(previous.snapshot?.scene, snapshot.scene, patch, frame);
          const transition = createSvgAnimationState({
            registry: nextRegistry,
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
          registry: nextRegistry,
          reusableHandlers,
        });
        hydrationApplied = true;
        hydration = this.applyHydrationWithRecovery(previous.hydration, hydrationBinding, controller => {
          hydration = controller;
        });

        for (const control of animationTransition?.retired ?? []) {
          if (!control.gate.enabled) continue;
          // 先登记恢复条目再关闭 gate，确保 prepareSuspend() 抛错时 rollback 仍会重新打开 gate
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
          registry: nextRegistry,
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
            this.restoreHydrationOrThrow(previous.hydration, previous.hydrationBinding);
          },
        ]);
      },
      dispose: () => {
        runBestEffortCleanup([
          ...(rolledBack ? [disposeCandidateHydration] : []),
          ...(committed && !rolledBack
            ? (animationTransition?.retired.map(control => () => control.controls.dispose()) ?? [])
            : []),
        ]);
      },
    };
  }

  private applyHydrationWithRecovery(
    existing: HydrationController | undefined,
    binding: RuntimeHydrationBinding | undefined,
    onSetupFailure?: (controller: HydrationController) => void,
  ): HydrationController | undefined {
    try {
      return applyRuntimeHydration(existing, this.host, binding, RenderMode.Svg);
    } catch (cause) {
      const setupFailure = recoverHydrationSetupFailure(cause);
      if (setupFailure !== undefined) {
        onSetupFailure?.(setupFailure.controller);
        throw setupFailure.cause;
      }
      throw cause;
    }
  }

  private restoreHydrationOrThrow(controller: HydrationController, binding: RuntimeHydrationBinding | undefined): void {
    try {
      controller.update(binding ?? EMPTY_HYDRATION_UPDATE);
    } catch (cause) {
      const setupFailure = recoverHydrationSetupFailure(cause);
      if (setupFailure !== undefined) throw setupFailure.cause;
      throw cause;
    }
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
