import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';

import { hasSceneAnimations } from '../../_animation';
import { recoverHydrationSetupFailure } from '../../_hydration';
import type { HydrationController } from '../../_hydration';
import { prepareRuntimeSceneContent } from '../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type { InputRenderRuntimeConfig } from '../config';
import type { CanvasRenderer, CanvasRendererImmutableOptions } from '../renderer';
import { defineBuiltinRenderer } from '../renderer';
import { diffCommitAnimations } from '../runtime-options';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from '../scene-frame';
import { createDisposableCleanupQueue, runBestEffortCleanup, isRuntimeStructurallyEqual } from '../shared';
import type { CanvasAnimationState } from './animation';
import {
  recoverCanvasAnimationCommitFailure,
  createCanvasAnimation,
  recoverCanvasAnimationSetupFailure,
} from './animation';
import {
  captureBitmap,
  createBitmap,
  createIncrementalBitmap,
  paintBitmap,
  paintBitmapRegion,
  readCanvasHostStyle,
  calculateCanvasBitmapSize,
  getDevicePixelRatio,
} from './bitmap';
import type { CanvasHostStyle } from './bitmap';
import type { CanvasDisplayItem } from './display-list';
import { buildDisplayList, prepareDisplayListUpdate } from './display-list';
import type { CanvasHitCache, CanvasHydrationBinding } from './hydration';
import { applyCanvasHydration, buildCanvasHydrationBinding } from './hydration';
import { collectCanvasImageHrefs, createCanvasImageLoader } from './images';

/** 创建内置 Canvas 渲染器 */
export const createBuiltinCanvasRenderer = (
  host: HTMLCanvasElement,
  options: CanvasRendererImmutableOptions,
): CanvasRenderer => {
  const immutableOptions = Object.freeze({
    ...options,
    devicePixelRatio: getDevicePixelRatio(options),
  });
  let currentSnapshot: SceneRuntimeSnapshot | undefined;
  let currentBitmap: HTMLCanvasElement | undefined;
  let currentAnimation: CanvasAnimationState | undefined;
  let currentHydration: HydrationController | undefined;
  let currentHydrationBinding: CanvasHydrationBinding | undefined;
  let currentHitCache: CanvasHitCache | undefined;
  let currentPaintConfig: InputRenderRuntimeConfig['animation'];
  let currentDisplayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  let currentConfig: InputRenderRuntimeConfig | undefined;
  let currentHostStyle: CanvasHostStyle | undefined;
  const candidateHydrationCleanup = createDisposableCleanupQueue<HydrationController>();
  const candidateAnimationCleanup = createDisposableCleanupQueue<CanvasAnimationState>();

  const redraw = (): void => {
    if (currentSnapshot === undefined || currentConfig === undefined) return;

    const hostStyle = readCanvasHostStyle(host);
    currentHostStyle = hostStyle;
    if (currentAnimation !== undefined) {
      currentAnimation.renderFrame();
      return;
    }

    const time = currentConfig.animation?.snapshotAt ?? (currentConfig.animation?.enabled === false ? undefined : 0);
    const bitmap = createBitmap({
      host,
      size: calculateCanvasBitmapSize(currentSnapshot, currentConfig, immutableOptions),
      snapshot: currentSnapshot,
      options: immutableOptions,
      hostStyle,
      time,
      animationFrame: undefined,
      getImage: imageLoader.getImage,
    });
    currentBitmap = bitmap;
    if (host.width !== bitmap.width) host.width = bitmap.width;
    if (host.height !== bitmap.height) host.height = bitmap.height;
    paintBitmap(host, bitmap);
  };
  const imageLoader = createCanvasImageLoader(redraw);
  const themeObserver = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(redraw);
  themeObserver?.observe(host.ownerDocument.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme', 'style'],
  });

  const prepare = (
    patch: Extract<SceneCommit, { kind: 'patch' }> | undefined,
    snapshot: SceneRuntimeSnapshot,
    config: InputRenderRuntimeConfig,
    frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
  ): ReconcilerPreparedCommit => {
    if (
      patch &&
      !patch.patches.length &&
      !patch.root &&
      currentSnapshot &&
      currentBitmap &&
      isRuntimeStructurallyEqual(currentConfig, config)
    ) {
      const size = calculateCanvasBitmapSize(snapshot, config, immutableOptions);
      if (
        host.width === size.width &&
        host.height === size.height &&
        isRuntimeStructurallyEqual(currentHostStyle, readCanvasHostStyle(host))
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
    }
    const imageStage = imageLoader.stage(collectCanvasImageHrefs(snapshot));

    try {
      const replaceScene = patch === undefined;
      const reuseAnimation =
        currentAnimation !== undefined &&
        config.animation?.enabled !== false &&
        config.animation?.snapshotAt === undefined &&
        hasSceneAnimations(prepareRuntimeSceneContent(snapshot.scene)) &&
        !replaceScene &&
        isRuntimeStructurallyEqual(currentPaintConfig, config.animation);
      const candidateTime = reuseAnimation
        ? currentAnimation?.controls.time
        : (config.animation?.snapshotAt ?? (config.animation?.enabled === false ? undefined : 0));
      const animationCandidate = reuseAnimation
        ? currentAnimation?.stage(snapshot, diffCommitAnimations(currentSnapshot, snapshot, patch, frame))
        : undefined;

      const targetSize = calculateCanvasBitmapSize(snapshot, config, immutableOptions);
      const bitmapSizeStable =
        currentBitmap?.width === targetSize.width &&
        currentBitmap.height === targetSize.height &&
        host.width === targetSize.width &&
        host.height === targetSize.height;
      const hostStyle = readCanvasHostStyle(host);
      const hostStyleStable = isRuntimeStructurallyEqual(currentHostStyle, hostStyle);
      const reuseBitmap =
        patch?.patches.length === 0 &&
        patch.root === undefined &&
        currentBitmap !== undefined &&
        bitmapSizeStable &&
        currentSnapshot?.scene === snapshot.scene &&
        isRuntimeStructurallyEqual(currentPaintConfig, config.animation) &&
        hostStyleStable;

      const displayUpdate =
        reuseBitmap || !bitmapSizeStable || !hostStyleStable
          ? undefined
          : prepareDisplayListUpdate(currentDisplayList, patch, frame.rootOf);

      // display list 会拒绝任意层级的 animation，dirty rollback 因而可安全读取 committed bitmap
      const incrementalBitmap =
        displayUpdate !== undefined && currentBitmap !== undefined
          ? createIncrementalBitmap({
              host,
              committedBitmap: currentBitmap,
              snapshot,
              options: immutableOptions,
              hostStyle,
              time: candidateTime,
              getImage: imageStage.getImage,
              update: displayUpdate,
            })
          : undefined;
      const bitmap = reuseBitmap
        ? currentBitmap
        : incrementalBitmap?.kind === 'dirty'
          ? incrementalBitmap.bitmap
          : incrementalBitmap?.kind === 'offscreen'
            ? currentBitmap
            : createBitmap({
                host,
                size: targetSize,
                snapshot,
                options: immutableOptions,
                hostStyle,
                time: candidateTime,
                animationFrame: animationCandidate,
                getImage: imageStage.getImage,
              });

      const candidateDisplayList = reuseBitmap
        ? currentDisplayList
        : (displayUpdate?.items ?? buildDisplayList(snapshot));
      const rollbackBitmap =
        reuseBitmap || incrementalBitmap !== undefined || host.width <= 0 || host.height <= 0
          ? undefined
          : captureBitmap(host);

      const previousSnapshot = currentSnapshot;
      const previousBitmap = currentBitmap;
      const previousAnimation = currentAnimation;
      const previousHydration = currentHydration;
      const previousHydrationBinding = currentHydrationBinding;
      const previousHitCache = currentHitCache;
      const previousPaintConfig = currentPaintConfig;
      const previousDisplayList = currentDisplayList;
      const previousConfig = currentConfig;
      const previousHostStyle = currentHostStyle;
      const previousHostSize = Object.freeze({ width: host.width, height: host.height });
      let animation: CanvasAnimationState | undefined;

      const disposeCandidateAnimation = (): void => {
        if (reuseAnimation) return;

        const candidate = animation;
        if (candidate === undefined) return;

        candidateAnimationCleanup.dispose(candidate);
        if (animation === candidate) animation = undefined;
      };

      let rollbackAnimationRebind: (() => void) | undefined;
      let retryAnimationCommitRollback: (() => void) | undefined;
      let previousAnimationRunning: boolean | undefined;
      let hydration: HydrationController | undefined;
      let hydrationBinding: CanvasHydrationBinding | undefined;
      let hitCache: CanvasHitCache | undefined;

      const disposeCandidateHydration = (): void => {
        if (previousHydration !== undefined) return;
        const candidate = hydration;
        if (candidate === undefined) return;

        candidateHydrationCleanup.dispose(candidate);
        hydration = undefined;
      };

      let committed = false;
      let rolledBack = false;
      let hostMutated = false;
      let committedBitmapMutated = false;
      let hydrationApplied = false;

      return Object.freeze({
        commit: () => {
          if (!reuseBitmap) {
            if (incrementalBitmap?.kind === 'dirty' && previousBitmap !== undefined) {
              committedBitmapMutated = true;
              paintBitmapRegion(previousBitmap, incrementalBitmap.bitmap, incrementalBitmap.region, 'full');
              hostMutated = true;
              paintBitmapRegion(host, incrementalBitmap.bitmap, incrementalBitmap.region, 'full');
            } else if (incrementalBitmap === undefined) {
              hostMutated = true;
              host.width = targetSize.width;
              host.height = targetSize.height;
              paintBitmap(host, bitmap);
            }
          }

          if (reuseAnimation) animation = previousAnimation;
          else if (incrementalBitmap === undefined) {
            try {
              animation = createCanvasAnimation(host, snapshot, config, immutableOptions, imageLoader.getImage);
            } catch (cause) {
              const setupFailure = recoverCanvasAnimationSetupFailure(cause);
              if (setupFailure !== undefined) {
                animation = setupFailure.state;
                candidateAnimationCleanup.retain(setupFailure.state);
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

          if (!reuseAnimation && previousAnimation !== undefined) {
            // 先记录运行态，避免 suspend() 内部抛错时 rollback 丢失恢复标记
            previousAnimationRunning = previousAnimation.controls.isRunning;
            previousAnimationRunning = previousAnimation.suspend();
          }

          const preparedHydration = buildCanvasHydrationBinding(host, snapshot, config, animation, previousHitCache);
          hydrationBinding = preparedHydration.binding;
          hitCache = preparedHydration.hitCache;
          hydrationApplied = true;

          try {
            hydration = applyCanvasHydration(previousHydration, host, hydrationBinding);
          } catch (cause) {
            const setupFailure = recoverHydrationSetupFailure(cause);
            if (setupFailure !== undefined) {
              hydration = setupFailure.controller;
              throw setupFailure.cause;
            }

            throw cause;
          }

          currentSnapshot = snapshot;
          currentBitmap = incrementalBitmap === undefined ? bitmap : previousBitmap;
          currentHydration = hydration;
          currentHydrationBinding = hydrationBinding;
          currentHitCache = hitCache;
          currentAnimation = animation;
          currentPaintConfig = config.animation;
          currentDisplayList = candidateDisplayList;
          currentConfig = config;
          currentHostStyle = hostStyle;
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
              if (previousAnimationRunning !== undefined) previousAnimation?.resume(previousAnimationRunning);
            },
            () => {
              if (incrementalBitmap?.kind === 'dirty') {
                if (committedBitmapMutated && previousBitmap !== undefined) {
                  paintBitmapRegion(previousBitmap, incrementalBitmap.rollback, incrementalBitmap.region, 'region');
                }

                if (hostMutated) {
                  paintBitmapRegion(host, incrementalBitmap.rollback, incrementalBitmap.region, 'region');
                }
              } else if (incrementalBitmap === undefined && hostMutated) {
                host.width = previousHostSize.width;
                host.height = previousHostSize.height;
                paintBitmap(host, rollbackBitmap ?? previousBitmap);
              }
            },
            () => {
              currentSnapshot = previousSnapshot;
              currentBitmap = previousBitmap;
              currentHydration = previousHydration;
              currentHydrationBinding = previousHydrationBinding;
              currentHitCache = previousHitCache;
              currentAnimation = previousAnimation;
              currentPaintConfig = previousPaintConfig;
              currentDisplayList = previousDisplayList;
              currentConfig = previousConfig;
              currentHostStyle = previousHostStyle;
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
            ...(committed && !rolledBack && !reuseAnimation && previousAnimation !== undefined
              ? [() => candidateAnimationCleanup.dispose(previousAnimation)]
              : []),
            () => imageStage.dispose(),
          ]);
        },
      });
    } catch (cause) {
      imageStage.rollback();
      throw cause;
    }
  };

  return defineBuiltinRenderer(
    {
      backend: 'canvas',
      host,
      capability: 'entity',
      read: () => {
        if (currentSnapshot === undefined)
          throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer is not committed');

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
              currentHitCache = undefined;
            }
          },
          () => candidateHydrationCleanup.disposePending(),
          () => {
            if (animation !== undefined) candidateAnimationCleanup.dispose(animation);
            if (currentAnimation === animation) currentAnimation = undefined;
          },
          () => candidateAnimationCleanup.disposePending(),
          () => themeObserver?.disconnect(),
          () => imageLoader.dispose(),
          () => {
            currentBitmap = undefined;
            currentSnapshot = undefined;
            currentPaintConfig = undefined;
            currentDisplayList = undefined;
            currentConfig = undefined;
          },
        ]);
      },
    },
    (message, snapshot, config, _mode, frame) =>
      prepare(message.kind === 'patch' ? message : undefined, snapshot, config, frame),
  );
};
