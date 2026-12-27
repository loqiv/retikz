import { isJsonStructurallyEqual } from '@retikz/foundation';
import { boundsRectsIntersect } from '@retikz/math';
import type { SceneCommit } from '@retikz/reconciler';

import type {
  InputRenderRuntimeConfig,
  PreparedSceneFrame,
  RenderAnimationConfig,
  SceneRuntimeSnapshot,
} from '../../../_runtime';
import type { CanvasRendererOptions } from '../../../_runtime';
import type {
  CanvasAnimationFrame,
  CanvasBitmapSize,
  CanvasHostStyle,
  CanvasImageResolver,
  CanvasIncrementalBitmap,
} from '../surface';
import {
  calculateCanvasBitmapSize,
  captureBitmap,
  createBitmap,
  createDirtyBitmap,
  readCanvasHostStyle,
} from '../surface';
import type { CanvasDisplayItem } from './display-list';
import { buildDisplayList, prepareDisplayListUpdate } from './display-list';

type InputPrepareCanvasBitmapStage = {
  host: HTMLCanvasElement;
  patch: Extract<SceneCommit, { kind: 'patch' }> | undefined;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: CanvasRendererOptions;
  currentSnapshot: SceneRuntimeSnapshot | undefined;
  currentBitmap: HTMLCanvasElement | undefined;
  currentPaintConfig: RenderAnimationConfig | undefined;
  currentDisplayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  currentHostStyle: CanvasHostStyle | undefined;
  candidateTime: number | undefined;
  animationFrame: CanvasAnimationFrame | undefined;
  getImage: CanvasImageResolver;
  rootOf: PreparedSceneFrame['rootOf'];
};

/** Canvas 事务位图准备阶段的结果 */
export type PreparedCanvasBitmapStage = {
  targetSize: CanvasBitmapSize;
  hostStyle: CanvasHostStyle;
  shouldReuseBitmap: boolean;
  incrementalBitmap: CanvasIncrementalBitmap | undefined;
  bitmap: HTMLCanvasElement | undefined;
  candidateDisplayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  rollbackBitmap: HTMLCanvasElement | undefined;
};

/** 判定复用、增量脏区或全量离屏绘制，并按需捕获回滚像素 */
export const prepareCanvasBitmapStage = (input: InputPrepareCanvasBitmapStage): PreparedCanvasBitmapStage => {
  const {
    host,
    patch,
    snapshot,
    config,
    options,
    currentSnapshot,
    currentBitmap,
    currentPaintConfig,
    currentDisplayList,
    currentHostStyle,
    candidateTime,
    animationFrame,
    getImage,
    rootOf,
  } = input;

  const targetSize = calculateCanvasBitmapSize(snapshot.scene.layout, config, options.devicePixelRatio);
  const isBitmapSizeStable =
    currentBitmap?.width === targetSize.width &&
    currentBitmap.height === targetSize.height &&
    host.width === targetSize.width &&
    host.height === targetSize.height;
  const hostStyle = readCanvasHostStyle(host);
  const isHostStyleStable = isJsonStructurallyEqual(currentHostStyle, hostStyle);
  const shouldReuseBitmap =
    patch?.patches.length === 0 &&
    patch.root === undefined &&
    currentBitmap !== undefined &&
    isBitmapSizeStable &&
    currentSnapshot?.scene === snapshot.scene &&
    isJsonStructurallyEqual(currentPaintConfig, config.animation) &&
    isHostStyleStable;

  const displayUpdate =
    shouldReuseBitmap || !isBitmapSizeStable || !isHostStyleStable
      ? undefined
      : prepareDisplayListUpdate(currentDisplayList, patch, rootOf);

  // display list 会拒绝任意层级的 animation，dirty rollback 因而可安全读取 committed bitmap
  const incrementalBitmap =
    displayUpdate !== undefined && currentBitmap !== undefined
      ? createDirtyBitmap({
          host,
          committedBitmap: currentBitmap,
          snapshot,
          config,
          devicePixelRatio: options.devicePixelRatio,
          hostStyle,
          time: candidateTime,
          getImage,
          dirtyBounds: displayUpdate.dirty,
          selectPrimitives: repaintBounds => {
            const primitives = [];
            for (const item of displayUpdate.items) {
              if (boundsRectsIntersect(item.bounds, repaintBounds)) primitives.push(item.primitive);
            }
            return primitives;
          },
        })
      : undefined;

  const bitmap = shouldReuseBitmap
    ? currentBitmap
    : incrementalBitmap?.kind === 'dirty'
      ? incrementalBitmap.bitmap
      : incrementalBitmap?.kind === 'offscreen'
        ? currentBitmap
        : createBitmap({
            host,
            size: targetSize,
            snapshot,
            config,
            hostStyle,
            time: candidateTime,
            animationFrame,
            getImage,
          });

  const candidateDisplayList = shouldReuseBitmap
    ? currentDisplayList
    : animationFrame !== undefined
      ? undefined
      : (displayUpdate?.items ?? buildDisplayList(snapshot));
  const rollbackBitmap =
    shouldReuseBitmap || incrementalBitmap !== undefined || host.width <= 0 || host.height <= 0
      ? undefined
      : captureBitmap(host);

  return {
    targetSize,
    hostStyle,
    shouldReuseBitmap,
    incrementalBitmap,
    bitmap,
    candidateDisplayList,
    rollbackBitmap,
  };
};
