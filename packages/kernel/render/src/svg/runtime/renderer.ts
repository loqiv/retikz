import type { Scene } from '@retikz/core';
import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit } from '@retikz/reconciler';

import type { HydrationController } from '../../_hydration';
import {
  diffCommitAnimations,
  RendererExecutor,
  RenderMode,
  runBestEffortCleanup,
  RuntimeHydrationTransaction,
} from '../../_runtime';
import type {
  InputRenderRuntimeConfig,
  PreparedSceneFrame,
  RendererReceipt,
  RuntimeHydrationBinding,
  SceneRuntimeSnapshot,
  SvgRendererOptions,
} from '../../_runtime';
import { calculateDisplaySize } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { SvgDocumentPlan } from '../emit';
import { buildSvgDocumentPlan } from '../emit';
import type { SvgAnimationControl, SvgAnimationState } from './animation';
import { createSvgAnimationState } from './animation';
import { collectDescriptorOwnedAttributes, collectDescriptorOwnedStyles, MutationJournal } from './dom';
import { SvgHydrationBinding } from './hydration';
import type { MountedSvgDocumentPlan, PreparedEntityPatchPlan, ScenePatch } from './reconcile';
import {
  applyEntityPatchPlan,
  canApplyEntityPatch,
  mountDocumentPlan,
  prepareEntityPatchPlan,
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
  const plan = buildSvgDocumentPlan(scene, {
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
  private stoppedAnimations = new WeakMap<Element, Set<Animation>>();

  constructor(
    private readonly host: SVGSVGElement,
    private readonly options: SvgRendererOptions,
  ) {}

  /** 准备一次提交事务，按变更复杂度选择空补丁短路、纯水合更新、实体级增量补丁或单趟全量对账 */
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
        let committed = false;
        return {
          commit: () => {
            this.committed.snapshot = snapshot;
            committed = true;
          },
          rollback: () => {
            if (committed) this.committed.snapshot = before;
          },
          dispose: () => undefined,
        };
      }

      // 1b. 仅水合/回调配置变更（视觉与动画配置不变）：零 DOM 与动画重建
      if (visualConfigUnchanged) {
        return this.prepareHydrationOnlyCommit(snapshot, config);
      }
    }

    // 2. 实体级增量补丁 vs 全量单趟物化/对账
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

  /** 释放水合与动画并重置已提交保留态 */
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
        this.stoppedAnimations = new WeakMap<Element, Set<Animation>>();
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
    const hydrationTx = new RuntimeHydrationTransaction({
      host: this.host,
      renderer: RenderMode.Svg,
      existing: previousHydration,
      previousBinding,
    });

    let committed = false;

    return {
      commit: () => {
        const nextBinding = SvgHydrationBinding.create({
          host: this.host,
          snapshot,
          config,
          registry: this.committed.registry,
          reusableHandlers,
          stoppedByElement: this.stoppedAnimations,
        });
        const hydration = hydrationTx.apply(nextBinding);
        this.committed.snapshot = snapshot;
        this.committed.hydration = hydration;
        this.committed.hydrationBinding = nextBinding;
        this.committed.config = config;
        committed = true;
      },
      rollback: () => {
        runBestEffortCleanup([
          () => hydrationTx.disposeCandidate(),
          () => {
            if (!committed) return;
            this.committed.snapshot = previousSnapshot;
            this.committed.hydration = previousHydration;
            this.committed.hydrationBinding = previousBinding;
            this.committed.config = previousConfig;
          },
          () => hydrationTx.restorePrevious(),
        ]);
      },
      dispose: () => undefined,
    };
  }

  private prepareFullOrPatchCommit(input: InputFullOrPatchCommit): ReconcilerPreparedCommit {
    const { patch, snapshot, config, frame, documentPlan, initialMount, entityPlan } = input;
    const previous: CommittedSvgState = { ...this.committed };
    const nextOwnedAttributes =
      documentPlan === undefined ? previous.ownedAttributes : collectDescriptorOwnedAttributes(documentPlan.document);
    const nextOwnedStyles =
      documentPlan === undefined ? previous.ownedStyles : collectDescriptorOwnedStyles(documentPlan.document);
    const preserveAnimation =
      patch !== undefined && isJsonStructurallyEqual(previous.config?.animation, config.animation);
    const reusableHandlers =
      previous.hydrationBinding !== undefined &&
      isObjectPropertiesEqual(previous.config?.handlerContributions, config.handlerContributions, { depth: 4 })
        ? previous.hydrationBinding.handlers
        : undefined;
    const hydrationTx = new RuntimeHydrationTransaction({
      host: this.host,
      renderer: RenderMode.Svg,
      existing: previous.hydration,
      previousBinding: previous.hydrationBinding,
    });

    let journal: MutationJournal | undefined;
    let animation: SvgAnimationState | undefined;
    let animationTransition:
      | Readonly<{ created: ReadonlyArray<SvgAnimationControl>; retired: ReadonlyArray<SvgAnimationControl> }>
      | undefined;
    let deactivatedPreviousAnimation: SvgAnimationState | undefined;
    const suspendedAnimation: Array<{ control: SvgAnimationControl; resume?: () => void }> = [];
    let committed = false;
    let rolledBack = false;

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

        const hydrationBinding = SvgHydrationBinding.create({
          host: this.host,
          snapshot,
          config,
          registry: nextRegistry,
          reusableHandlers,
          stoppedByElement: this.stoppedAnimations,
        });
        const hydration = hydrationTx.apply(hydrationBinding);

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
          () => hydrationTx.disposeCandidate(),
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
            if (committed) Object.assign(this.committed, previous);
          },
          () => hydrationTx.restorePrevious(),
        ]);
      },
      dispose: () => {
        if (!committed || rolledBack) return;
        runBestEffortCleanup(animationTransition?.retired.map(control => () => control.controls.dispose()) ?? []);
      },
    };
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
