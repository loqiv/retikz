import { isJsonStructurallyEqual } from '@retikz/foundation';
import { boundsRectsIntersect } from '@retikz/math';
import type { SceneCommit } from '@retikz/reconciler';

import type {
  CanvasRendererOptions,
  InputRenderRuntimeConfig,
  PreparedSceneFrame,
  SceneRuntimeSnapshot,
} from '../../../_runtime';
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

type CommittedBitmapView = Readonly<{
  snapshot: SceneRuntimeSnapshot | undefined;
  bitmap: HTMLCanvasElement | undefined;
  config: InputRenderRuntimeConfig | undefined;
  displayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  hostStyle: CanvasHostStyle | undefined;
}>;

type InputPrepareCanvasBitmapStage = {
  host: HTMLCanvasElement;
  patch: Extract<SceneCommit, { kind: 'patch' }> | undefined;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: CanvasRendererOptions;
  committed: CommittedBitmapView;
  time: number | undefined;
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

/** 判定复用、增量脏区或全量离屏绘制，并按需捕获回滚像素（仅同步读取 `committed`，不保留其可变引用） */
export const prepareCanvasBitmapStage = (input: InputPrepareCanvasBitmapStage): PreparedCanvasBitmapStage => {
  const { host, patch, snapshot, config, options, committed, time, animationFrame, getImage, rootOf } = input;
  const {
    snapshot: currentSnapshot,
    bitmap: currentBitmap,
    config: currentConfig,
    displayList: currentDisplayList,
    hostStyle: currentHostStyle,
  } = committed;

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
    isJsonStructurallyEqual(currentConfig?.animation, config.animation) &&
    isHostStyleStable;

  const displayUpdate =
    shouldReuseBitmap || !isBitmapSizeStable || !isHostStyleStable
      ? undefined
      : prepareDisplayListUpdate(currentDisplayList, patch, rootOf);

  const renderBase = { host, snapshot, config, hostStyle, time, getImage };

  // display list 会拒绝任意层级的 animation，dirty rollback 因而可安全读取 committed bitmap
  const incrementalBitmap =
    displayUpdate !== undefined && currentBitmap !== undefined
      ? createDirtyBitmap({
          ...renderBase,
          committedBitmap: currentBitmap,
          devicePixelRatio: options.devicePixelRatio,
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
        : createBitmap({ ...renderBase, size: targetSize, animationFrame });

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
