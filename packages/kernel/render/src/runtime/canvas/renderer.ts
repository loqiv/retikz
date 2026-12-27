import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';

import { hasSceneAnimations } from '../../_animation';
import { recoverHydrationSetupFailure } from '../../_hydration';
import type { HydrationController } from '../../_hydration';
import { prepareRuntimeSceneContent } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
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
import type { CanvasRendererOptions, RendererReceipt } from '../renderer';
import { RendererExecutor, RenderMode } from '../renderer';
import { createCanvasAnimation } from './animation';
import { recoverCanvasAnimationCommitFailure, recoverCanvasAnimationSetupFailure } from './animation-index';
import type { CanvasAnimationState } from './animation-index';
import {
  calculateCanvasBitmapSize,
  createBitmap,
  getDevicePixelRatio,
  paintBitmap,
  paintBitmapRegion,
  prepareCanvasBitmapStage,
  readCanvasHostStyle,
} from './bitmap';
import type { CanvasHostStyle } from './bitmap';
import type { CanvasDisplayItem } from './display-list';
import type { CanvasHitCache } from './hydration';
import { buildCanvasHydrationBinding } from './hydration';
import { CanvasImageLoader, collectCanvasImageHrefs } from './images';
import type { CanvasImageResolver } from './images';

type CommittedCanvasState = {
  snapshot: SceneRuntimeSnapshot | undefined;
  bitmap: HTMLCanvasElement | undefined;
  animation: CanvasAnimationState | undefined;
  hydration: HydrationController | undefined;
  hydrationBinding: RuntimeHydrationBinding | undefined;
  hitCache: CanvasHitCache | undefined;
  displayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  config: InputRenderRuntimeConfig | undefined;
  hostStyle: CanvasHostStyle | undefined;
};

/** 维护内置 Canvas 渲染器的已提交状态、图片缓存、主题监听与事务生命周期 */
class BuiltinCanvasRenderer {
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
    this.options = Object.freeze({
      ...options,
      devicePixelRatio: getDevicePixelRatio(options.devicePixelRatio),
    });
    const onRedraw = () => this.redraw();
    this.imageLoader = new CanvasImageLoader(onRedraw);
    this.getImage = href => this.imageLoader.ensureImage(href);
    this.themeObserver = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(onRedraw);
    this.themeObserver?.observe(host.ownerDocument.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
    });
  }

  /** 准备一次全量或增量 Canvas 提交，返回原子 commit / rollback / dispose 事务句柄 */
  prepare(
    patch: Extract<SceneCommit, { kind: 'patch' }> | undefined,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
    frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
  ): ReconcilerPreparedCommit {
    if (
      patch &&
      !patch.patches.length &&
      !patch.root &&
      this.committed.snapshot &&
      this.committed.bitmap &&
      isObjectPropertiesEqual(this.committed.config, config, { depth: 5 })
    ) {
      const size = calculateCanvasBitmapSize(snapshot.scene.layout, config, this.options.devicePixelRatio);
      if (
        this.host.width === size.width &&
        this.host.height === size.height &&
        isJsonStructurallyEqual(this.committed.hostStyle, readCanvasHostStyle(this.host))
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
    }

    const imageStage = this.imageLoader.stage(collectCanvasImageHrefs(snapshot.scene.resources.paints));

    try {
      const replaceScene = patch === undefined;
      const reuseAnimation =
        this.committed.animation !== undefined &&
        config.animation?.enabled !== false &&
        config.animation?.snapshotAt === undefined &&
        hasSceneAnimations(prepareRuntimeSceneContent(snapshot.scene)) &&
        !replaceScene &&
        isJsonStructurallyEqual(this.committed.config?.animation, config.animation);
      const canReuseHitCache =
        patch !== undefined &&
        patch.patches.length === 0 &&
        patch.root === undefined &&
        this.committed.snapshot?.scene === snapshot.scene;
      const candidateTime = reuseAnimation
        ? this.committed.animation?.controls.time
        : (config.animation?.snapshotAt ?? (config.animation?.enabled === false ? undefined : 0));
      const animationCandidate = reuseAnimation
        ? this.committed.animation?.stage(
            snapshot,
            diffCommitAnimations(this.committed.snapshot?.scene, snapshot.scene, patch, frame),
            config.onWarn,
          )
        : undefined;

      const { targetSize, hostStyle, reuseBitmap, incrementalBitmap, bitmap, candidateDisplayList, rollbackBitmap } =
        prepareCanvasBitmapStage({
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

      const previous: CommittedCanvasState = { ...this.committed };
      const previousHostSize = { width: this.host.width, height: this.host.height };
      let animation: CanvasAnimationState | undefined;

      const disposeCandidateAnimation = (): void => {
        if (reuseAnimation) return;

        const candidate = animation;
        if (candidate === undefined) return;

        this.candidateAnimationCleanup.dispose(candidate);
        if (animation === candidate) animation = undefined;
      };

      let rollbackAnimationRebind: (() => void) | undefined;
      let retryAnimationCommitRollback: (() => void) | undefined;
      let previousAnimationRunning: boolean | undefined;
      let hydration: HydrationController | undefined;
      let hydrationBinding: RuntimeHydrationBinding | undefined;
      let hitCache: CanvasHitCache | undefined;

      const disposeCandidateHydration = (): void => {
        if (previous.hydration !== undefined) return;
        const candidate = hydration;
        if (candidate === undefined) return;

        this.candidateHydrationCleanup.dispose(candidate);
        hydration = undefined;
      };

      let committed = false;
      let rolledBack = false;
      let hostMutated = false;
      let committedBitmapMutated = false;
      let hydrationApplied = false;

      return {
        commit: () => {
          if (!reuseBitmap) {
            if (incrementalBitmap?.kind === 'dirty' && previous.bitmap !== undefined) {
              committedBitmapMutated = true;
              paintBitmapRegion(previous.bitmap, incrementalBitmap.bitmap, incrementalBitmap.region, 'full');
              hostMutated = true;
              paintBitmapRegion(this.host, incrementalBitmap.bitmap, incrementalBitmap.region, 'full');
            } else if (incrementalBitmap === undefined) {
              hostMutated = true;
              this.host.width = targetSize.width;
              this.host.height = targetSize.height;
              paintBitmap(this.host, bitmap);
            }
          }

          if (reuseAnimation) animation = previous.animation;
          else if (incrementalBitmap === undefined) {
            try {
              animation = createCanvasAnimation({
                host: this.host,
                snapshot,
                animation: config.animation,
                options: this.options,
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

          if (reuseAnimation && animation !== undefined) {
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

          if (!reuseAnimation && previous.animation !== undefined) {
            // 先记录运行态，避免 suspend() 内部抛错时 rollback 丢失恢复标记
            previousAnimationRunning = previous.animation.controls.isRunning;
            previousAnimationRunning = previous.animation.suspend();
          }

          const preparedHydration = buildCanvasHydrationBinding({
            host: this.host,
            snapshot,
            config,
            animation,
            previousHitCache: previous.hitCache,
            canReuseHitCache,
          });
          hydrationBinding = preparedHydration.binding;
          hitCache = preparedHydration.hitCache;
          hydrationApplied = true;

          try {
            hydration = applyRuntimeHydration(previous.hydration, this.host, hydrationBinding, RenderMode.Canvas);
          } catch (cause) {
            const setupFailure = recoverHydrationSetupFailure(cause);
            if (setupFailure !== undefined) {
              hydration = setupFailure.controller;
              throw setupFailure.cause;
            }

            throw cause;
          }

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
            () => {
              const retry = retryAnimationCommitRollback;
              if (retry === undefined) return;

              retry();
              if (retryAnimationCommitRollback === retry) retryAnimationCommitRollback = undefined;
            },
            () => {
              rollbackAnimationRebind?.();
            },
            disposeCandidateHydration,
            ...(!reuseAnimation ? [disposeCandidateAnimation] : []),
            () => {
              if (previousAnimationRunning !== undefined) previous.animation?.resume(previousAnimationRunning);
            },
            () => {
              if (incrementalBitmap?.kind === 'dirty') {
                if (committedBitmapMutated && previous.bitmap !== undefined) {
                  paintBitmapRegion(previous.bitmap, incrementalBitmap.rollback, incrementalBitmap.region, 'region');
                }

                if (hostMutated) {
                  paintBitmapRegion(this.host, incrementalBitmap.rollback, incrementalBitmap.region, 'region');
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

              try {
                previous.hydration.update(previous.hydrationBinding ?? EMPTY_HYDRATION_UPDATE);
              } catch (cause) {
                const setupFailure = recoverHydrationSetupFailure(cause);
                if (setupFailure !== undefined) throw setupFailure.cause;
                throw cause;
              }
            },
            () => imageStage.rollback(),
          ]);
        },
        dispose: () => {
          runBestEffortCleanup([
            ...(rolledBack
              ? [
                  () => {
                    const retry = retryAnimationCommitRollback;
                    if (retry === undefined) return;

                    retry();
                    if (retryAnimationCommitRollback === retry) retryAnimationCommitRollback = undefined;
                  },
                  () => {
                    disposeCandidateHydration();
                  },
                  ...(!reuseAnimation ? [disposeCandidateAnimation] : []),
                ]
              : []),
            ...(committed && !rolledBack && !reuseAnimation && previous.animation !== undefined
              ? [() => this.candidateAnimationCleanup.dispose(previous.animation!)]
              : []),
            () => imageStage.dispose(),
          ]);
        },
      };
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
      options: this.options,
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

/** 创建内置 Canvas 渲染执行器 */
export const createBuiltinCanvasRenderer = (
  host: HTMLCanvasElement,
  options: CanvasRendererOptions = {},
): RendererExecutor => {
  const renderer = new BuiltinCanvasRenderer(host, options);

  return new RendererExecutor(
    (message, snapshot, config, frame) =>
      renderer.prepare(message.kind === 'patch' ? message : undefined, snapshot, config, frame),
    () => renderer.read(),
    () => renderer.dispose(),
  );
};
