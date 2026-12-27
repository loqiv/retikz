import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';

import { hasSceneAnimations } from '../../_animation';
import type { HydrationController } from '../../_hydration';
import {
  applyRuntimeHydrationWithRecovery,
  diffCommitAnimations,
  DisposableCleanupQueue,
  restoreRuntimeHydration,
  runBestEffortCleanup,
} from '../../_runtime';
import type { InputRenderRuntimeConfig, PreparedSceneFrame, SceneRuntimeSnapshot } from '../../_runtime';
import type { CanvasRendererOptions, RendererReceipt } from '../../_runtime';
import { RendererExecutor, RenderMode } from '../../_runtime';
import { prepareRuntimeSceneContent } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { CanvasAnimationCandidate, CanvasAnimationState } from './animation';
import {
  createCanvasAnimation,
  recoverCanvasAnimationCommitFailure,
  recoverCanvasAnimationSetupFailure,
} from './animation';
import type { CanvasHitCache } from './hydration';
import { CanvasHydrationBinding } from './hydration';
import type { CanvasDisplayItem, PreparedCanvasBitmapStage } from './state';
import { prepareCanvasBitmapStage } from './state';
import type { CanvasHostStyle, CanvasImageResolver, CanvasImageStage } from './surface';
import {
  calculateCanvasBitmapSize,
  CanvasImageLoader,
  collectCanvasImageHrefs,
  createBitmap,
  getDevicePixelRatio,
  paintBitmap,
  paintBitmapRegion,
  readCanvasHostStyle,
} from './surface';

type ScenePatch = Extract<SceneCommit, { kind: 'patch' }>;

type CommittedCanvasState = {
  snapshot: SceneRuntimeSnapshot | undefined;
  bitmap: HTMLCanvasElement | undefined;
  animation: CanvasAnimationState | undefined;
  hydration: HydrationController | undefined;
  hydrationBinding: CanvasHydrationBinding | undefined;
  hitCache: CanvasHitCache | undefined;
  displayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  config: InputRenderRuntimeConfig | undefined;
  hostStyle: CanvasHostStyle | undefined;
};

type InputFullOrIncrementalCommit = {
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  imageStage: CanvasImageStage;
  bitmapStage: PreparedCanvasBitmapStage;
  shouldReuseAnimation: boolean;
  animationCandidate: CanvasAnimationCandidate | undefined;
  canReuseHitCache: boolean;
};

/** 维护 Canvas 渲染器的已提交状态、图片缓存、主题监听与事务生命周期 */
class CanvasRenderer {
  private readonly options: CanvasRendererOptions;
  private readonly committed: CommittedCanvasState = {
    snapshot: undefined,
    bitmap: undefined,
    animation: undefined,
    hydration: undefined,
    hydrationBinding: undefined,
    hitCache: undefined,
    displayList: undefined,
    config: undefined,
    hostStyle: undefined,
  };
  private readonly candidateHydrationCleanup = new DisposableCleanupQueue<HydrationController>();
  private readonly candidateAnimationCleanup = new DisposableCleanupQueue<CanvasAnimationState>();
  private readonly imageLoader: CanvasImageLoader;
  private readonly getImage: CanvasImageResolver;
  private readonly themeObserver: MutationObserver | undefined;

  constructor(
    private readonly host: HTMLCanvasElement,
    options: CanvasRendererOptions,
  ) {
    this.options = {
      ...options,
      devicePixelRatio: getDevicePixelRatio(options.devicePixelRatio),
    };
    const onRedraw = () => this.redraw();
    this.imageLoader = new CanvasImageLoader(onRedraw);
    this.getImage = href => this.imageLoader.ensureImage(href);
    this.themeObserver = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(onRedraw);
    this.themeObserver?.observe(host.ownerDocument.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
    });
  }

  /** 准备一次提交事务，按变更复杂度选择空补丁短路、纯水合更新、脏区增量或全量提交 */
  prepare(
    patch: ScenePatch | undefined,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
    frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
  ): ReconcilerPreparedCommit {
    const isEmptyPatch = patch !== undefined && !patch.patches.length && !patch.root;

    // 1. 空补丁：按需检测配置与画布尺寸/样式稳定性，分别短路完全无变更或仅水合回调变更
    if (isEmptyPatch && this.committed.snapshot && this.committed.bitmap && this.committed.config !== undefined) {
      const configUnchanged = isObjectPropertiesEqual(this.committed.config, config, { depth: 5 });
      const visualConfigUnchanged =
        configUnchanged ||
        (this.committed.config.width === config.width &&
          this.committed.config.height === config.height &&
          isJsonStructurallyEqual(this.committed.config.animation, config.animation) &&
          (this.committed.animation === undefined || this.committed.config.onWarn === config.onWarn));

      if (visualConfigUnchanged) {
        const size = calculateCanvasBitmapSize(snapshot.scene.layout, config, this.options.devicePixelRatio);
        if (
          this.host.width === size.width &&
          this.host.height === size.height &&
          isJsonStructurallyEqual(this.committed.hostStyle, readCanvasHostStyle(this.host))
        ) {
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

          // 1b. 仅水合/回调配置变更：零位图、零图片 stage、零动画时钟抖动
          return this.prepareHydrationOnlyCommit(snapshot, config);
        }
      }
    }

    // 2. 完整 / 脏区增量提交准备
    const imageStage = this.imageLoader.stage(collectCanvasImageHrefs(snapshot.scene.resources.paints));

    try {
      const isSceneReplaced = patch === undefined;
      const shouldReuseAnimation =
        !isSceneReplaced &&
        this.committed.animation !== undefined &&
        config.animation?.enabled !== false &&
        config.animation?.snapshotAt === undefined &&
        isJsonStructurallyEqual(this.committed.config?.animation, config.animation) &&
        hasSceneAnimations(prepareRuntimeSceneContent(snapshot.scene));
      const canReuseHitCache = isEmptyPatch && this.committed.snapshot?.scene === snapshot.scene;
      const candidateTime = shouldReuseAnimation
        ? this.committed.animation?.controls.time
        : (config.animation?.snapshotAt ?? (config.animation?.enabled === false ? undefined : 0));
      const animationCandidate = shouldReuseAnimation
        ? this.committed.animation?.stage(
            snapshot,
            diffCommitAnimations(this.committed.snapshot?.scene, snapshot.scene, patch, frame),
            config.onWarn,
          )
        : undefined;

      const bitmapStage = prepareCanvasBitmapStage({
        host: this.host,
        patch,
        snapshot,
        config,
        options: this.options,
        currentSnapshot: this.committed.snapshot,
        currentBitmap: this.committed.bitmap,
        currentPaintConfig: this.committed.config?.animation,
        currentDisplayList: this.committed.displayList,
        currentHostStyle: this.committed.hostStyle,
        candidateTime,
        animationFrame: animationCandidate,
        getImage: imageStage.getImage,
        rootOf: frame.rootOf,
      });

      return this.prepareFullOrIncrementalCommit({
        snapshot,
        config,
        imageStage,
        bitmapStage,
        shouldReuseAnimation,
        animationCandidate,
        canReuseHitCache,
      });
    } catch (cause) {
      imageStage.rollback();
      throw cause;
    }
  }

  /** 读取最近已提交的修订号与动画控制器回执 */
  read(): RendererReceipt {
    if (this.committed.snapshot === undefined) {
      throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer is not committed');
    }

    return Object.freeze({
      revision: this.committed.snapshot.revision,
      ...(this.committed.animation === undefined ? {} : { animation: this.committed.animation.controls }),
    });
  }

  /** 释放水合、动画、主题监听、图片缓存与待重试队列 */
  dispose(): void {
    const { hydration, animation } = this.committed;
    runBestEffortCleanup([
      () => {
        hydration?.dispose();
        if (this.committed.hydration === hydration) {
          this.committed.hydration = undefined;
          this.committed.hydrationBinding = undefined;
          this.committed.hitCache = undefined;
        }
      },
      () => this.candidateHydrationCleanup.disposePending(),
      () => {
        if (animation !== undefined) this.candidateAnimationCleanup.dispose(animation);
        if (this.committed.animation === animation) this.committed.animation = undefined;
      },
      () => this.candidateAnimationCleanup.disposePending(),
      () => this.themeObserver?.disconnect(),
      () => this.imageLoader.dispose(),
      () => {
        this.committed.bitmap = undefined;
        this.committed.snapshot = undefined;
        this.committed.displayList = undefined;
        this.committed.config = undefined;
        this.committed.hostStyle = undefined;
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
    const previousHitCache = this.committed.hitCache;
    const previousConfig = this.committed.config;
    const reusableUserHandlers =
      previousBinding !== undefined &&
      isObjectPropertiesEqual(previousConfig?.handlerContributions, config.handlerContributions, { depth: 4 })
        ? previousBinding.userHandlers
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
        const prepared = CanvasHydrationBinding.create({
          host: this.host,
          snapshot,
          config,
          animation: this.committed.animation,
          previousHitCache,
          canReuseHitCache: previousSnapshot?.scene === snapshot.scene,
          reusableUserHandlers,
        });
        hydrationApplied = true;
        hydration = applyRuntimeHydrationWithRecovery({
          existing: previousHydration,
          host: this.host,
          binding: prepared.binding,
          renderer: RenderMode.Canvas,
          onSetupFailure: controller => {
            hydration = controller;
            this.candidateHydrationCleanup.retain(controller);
          },
        });
        this.committed.snapshot = snapshot;
        this.committed.hydration = hydration;
        this.committed.hydrationBinding = prepared.binding;
        this.committed.hitCache = prepared.hitCache;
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
            this.committed.hitCache = previousHitCache;
            this.committed.config = previousConfig;
          },
          () => {
            if (!hydrationApplied || previousHydration === undefined) return;
            restoreRuntimeHydration(previousHydration, previousBinding);
          },
        ]);
      },
      dispose: () => {
        if (rolledBack) disposeCandidateHydration();
      },
    };
  }

  private prepareFullOrIncrementalCommit(input: InputFullOrIncrementalCommit): ReconcilerPreparedCommit {
    const { snapshot, config, imageStage, bitmapStage, shouldReuseAnimation, animationCandidate, canReuseHitCache } =
      input;
    const {
      targetSize,
      hostStyle,
      shouldReuseBitmap,
      incrementalBitmap,
      bitmap,
      candidateDisplayList,
      rollbackBitmap,
    } = bitmapStage;
    const previous: CommittedCanvasState = { ...this.committed };
    const previousHostSize = { width: this.host.width, height: this.host.height };
    const reusableUserHandlers =
      previous.hydrationBinding !== undefined &&
      isObjectPropertiesEqual(previous.config?.handlerContributions, config.handlerContributions, { depth: 4 })
        ? previous.hydrationBinding.userHandlers
        : undefined;

    let animation: CanvasAnimationState | undefined;
    let rollbackAnimationRebind: (() => void) | undefined;
    let retryAnimationCommitRollback: (() => void) | undefined;
    let previousAnimationRunning: boolean | undefined;
    let hydration: HydrationController | undefined;
    let hydrationBinding: CanvasHydrationBinding | undefined;
    let hitCache: CanvasHitCache | undefined;
    let committed = false;
    let rolledBack = false;
    let hostMutated = false;
    let committedBitmapMutated = false;
    let hydrationApplied = false;

    const disposeCandidateAnimation = (): void => {
      if (shouldReuseAnimation || animation === undefined) return;
      const candidate = animation;
      this.candidateAnimationCleanup.dispose(candidate);
      if (animation === candidate) animation = undefined;
    };

    const disposeCandidateHydration = (): void => {
      if (previous.hydration !== undefined || hydration === undefined) return;
      const candidate = hydration;
      this.candidateHydrationCleanup.dispose(candidate);
      hydration = undefined;
    };

    const retryPendingAnimationRollback = (): void => {
      const retry = retryAnimationCommitRollback;
      if (retry === undefined) return;
      retry();
      if (retryAnimationCommitRollback === retry) retryAnimationCommitRollback = undefined;
    };

    const rollbackPendingAnimationRebind = (): void => {
      const rollback = rollbackAnimationRebind;
      if (rollback === undefined) return;
      rollback();
      if (rollbackAnimationRebind === rollback) rollbackAnimationRebind = undefined;
    };

    return {
      commit: () => {
        if (!shouldReuseBitmap) {
          if (incrementalBitmap?.kind === 'dirty' && previous.bitmap !== undefined) {
            committedBitmapMutated = true;
            paintBitmapRegion(previous.bitmap, incrementalBitmap.bitmap, {
              region: incrementalBitmap.region,
              sourceKind: 'full',
            });
            hostMutated = true;
            paintBitmapRegion(this.host, incrementalBitmap.bitmap, {
              region: incrementalBitmap.region,
              sourceKind: 'full',
            });
          } else if (incrementalBitmap === undefined) {
            hostMutated = true;
            this.host.width = targetSize.width;
            this.host.height = targetSize.height;
            paintBitmap(this.host, bitmap);
          }
        }

        if (shouldReuseAnimation) {
          animation = previous.animation;
        } else if (incrementalBitmap === undefined) {
          try {
            animation = createCanvasAnimation({
              host: this.host,
              snapshot,
              animation: config.animation,
              getImage: this.getImage,
              onWarn: config.onWarn,
            });
          } catch (cause) {
            const setupFailure = recoverCanvasAnimationSetupFailure(cause);
            if (setupFailure !== undefined) {
              animation = setupFailure.state;
              this.candidateAnimationCleanup.retain(setupFailure.state);
              throw setupFailure.cause;
            }
            throw cause;
          }
        }

        if (shouldReuseAnimation && animation !== undefined) {
          try {
            rollbackAnimationRebind = animationCandidate?.commit();
          } catch (cause) {
            const recovery = recoverCanvasAnimationCommitFailure(cause);
            if (recovery !== undefined) {
              retryAnimationCommitRollback = recovery.retryRollback;
              throw recovery.cause;
            }
            throw cause;
          }
        }

        if (!shouldReuseAnimation && previous.animation !== undefined) {
          // 先记录运行态，避免 suspend() 内部抛错时 rollback 丢失恢复标记
          previousAnimationRunning = previous.animation.controls.isRunning;
          previousAnimationRunning = previous.animation.suspend();
        }

        const preparedHydration = CanvasHydrationBinding.create({
          host: this.host,
          snapshot,
          config,
          animation,
          previousHitCache: previous.hitCache,
          canReuseHitCache,
          reusableUserHandlers,
        });
        hydrationBinding = preparedHydration.binding;
        hitCache = preparedHydration.hitCache;
        hydrationApplied = true;
        hydration = applyRuntimeHydrationWithRecovery({
          existing: previous.hydration,
          host: this.host,
          binding: hydrationBinding,
          renderer: RenderMode.Canvas,
          onSetupFailure: controller => {
            hydration = controller;
            this.candidateHydrationCleanup.retain(controller);
          },
        });

        Object.assign(this.committed, {
          snapshot,
          bitmap: incrementalBitmap === undefined ? bitmap : previous.bitmap,
          hydration,
          hydrationBinding,
          hitCache,
          animation,
          displayList: candidateDisplayList,
          config,
          hostStyle,
        });
        imageStage.commit();
        committed = true;
      },
      rollback: () => {
        rolledBack = true;
        runBestEffortCleanup([
          retryPendingAnimationRollback,
          rollbackPendingAnimationRebind,
          disposeCandidateHydration,
          ...(!shouldReuseAnimation ? [disposeCandidateAnimation] : []),
          () => {
            if (previousAnimationRunning !== undefined) previous.animation?.resume(previousAnimationRunning);
          },
          () => {
            if (incrementalBitmap?.kind === 'dirty') {
              if (committedBitmapMutated && previous.bitmap !== undefined) {
                paintBitmapRegion(previous.bitmap, incrementalBitmap.rollback, {
                  region: incrementalBitmap.region,
                  sourceKind: 'region',
                });
              }
              if (hostMutated) {
                paintBitmapRegion(this.host, incrementalBitmap.rollback, {
                  region: incrementalBitmap.region,
                  sourceKind: 'region',
                });
              }
            } else if (incrementalBitmap === undefined && hostMutated) {
              this.host.width = previousHostSize.width;
              this.host.height = previousHostSize.height;
              paintBitmap(this.host, rollbackBitmap ?? previous.bitmap);
            }
          },
          () => {
            Object.assign(this.committed, previous);
          },
          () => {
            if (!hydrationApplied || previous.hydration === undefined) return;
            restoreRuntimeHydration(previous.hydration, previous.hydrationBinding);
          },
          () => imageStage.rollback(),
        ]);
      },
      dispose: () => {
        const retiredAnimation = committed && !rolledBack && !shouldReuseAnimation ? previous.animation : undefined;
        runBestEffortCleanup([
          ...(rolledBack
            ? [
                retryPendingAnimationRollback,
                rollbackPendingAnimationRebind,
                disposeCandidateHydration,
                ...(!shouldReuseAnimation ? [disposeCandidateAnimation] : []),
              ]
            : []),
          ...(retiredAnimation !== undefined ? [() => this.candidateAnimationCleanup.dispose(retiredAnimation)] : []),
          () => imageStage.dispose(),
        ]);
      },
    };
  }

  private redraw(): void {
    if (this.committed.snapshot === undefined || this.committed.config === undefined) return;

    const hostStyle = readCanvasHostStyle(this.host);
    this.committed.hostStyle = hostStyle;
    if (this.committed.animation !== undefined) {
      this.committed.animation.renderFrame();
      return;
    }

    const time =
      this.committed.config.animation?.snapshotAt ??
      (this.committed.config.animation?.enabled === false ? undefined : 0);
    const bitmap = createBitmap({
      host: this.host,
      size: calculateCanvasBitmapSize(
        this.committed.snapshot.scene.layout,
        this.committed.config,
        this.options.devicePixelRatio,
      ),
      snapshot: this.committed.snapshot,
      config: this.committed.config,
      hostStyle,
      time,
      animationFrame: undefined,
      getImage: this.getImage,
    });
    this.committed.bitmap = bitmap;
    if (this.host.width !== bitmap.width) this.host.width = bitmap.width;
    if (this.host.height !== bitmap.height) this.host.height = bitmap.height;
    paintBitmap(this.host, bitmap);
  }
}

/** 创建 Canvas 渲染执行器 */
export const createCanvasRenderer = (
  host: HTMLCanvasElement,
  options: CanvasRendererOptions = {},
): RendererExecutor => {
  const renderer = new CanvasRenderer(host, options);

  return new RendererExecutor(
    (message, snapshot, config, frame) =>
      renderer.prepare(message.kind === 'patch' ? message : undefined, snapshot, config, frame),
    () => renderer.read(),
    () => renderer.dispose(),
  );
};
