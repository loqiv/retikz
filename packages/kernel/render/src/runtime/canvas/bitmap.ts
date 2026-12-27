import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';
import { boundsRectsIntersect } from '@retikz/math';
import type { SceneCommit } from '@retikz/reconciler';

import { calculateDisplaySize, calculateMeetFit, getCanvasPixelRatio, prepareRuntimeSceneContent } from '../../_shared';
import { renderToCanvas } from '../../canvas-dom';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../error';
import type {
  InputRenderRuntimeConfig,
  PreparedSceneFrame,
  RenderAnimationConfig,
  SceneRuntimeSnapshot,
} from '../_shared';
import type { CanvasRendererOptions } from '../renderer';
import type { CanvasAnimationFrame } from './animation-index';
import type { CanvasBounds, CanvasDisplayItem } from './display-list';
import { buildDisplayList, prepareDisplayListUpdate } from './display-list';
import type { CanvasImageResolver } from './images';

/** 全量与增量离屏位图需继承的宿主 CSS 绘制样式 */
export type CanvasHostStyle = Readonly<{
  defaultFontFamily?: string;
  currentColor?: string;
}>;

/** Canvas 提交的目标设备像素尺寸 */
type CanvasBitmapSize = Readonly<{ width: number; height: number }>;

/** 创建完整候选离屏位图所需的输入参数 */
type CreateBitmapInput = Readonly<{
  host: HTMLCanvasElement;
  size: CanvasBitmapSize;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: CanvasRendererOptions;
  hostStyle: CanvasHostStyle;
  time: number | undefined;
  animationFrame: CanvasAnimationFrame | undefined;
  getImage: CanvasImageResolver;
}>;

/** 创建增量脏区离屏位图所需的输入参数 */
type CreateIncrementalBitmapInput = Readonly<{
  host: HTMLCanvasElement;
  committedBitmap: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  options: CanvasRendererOptions;
  hostStyle: CanvasHostStyle;
  time: number | undefined;
  getImage: CanvasImageResolver;
  update: Readonly<{ items: ReadonlyArray<CanvasDisplayItem>; dirty: CanvasBounds }>;
}>;

/** Canvas 增量事务使用的候选像素、回滚像素与设备像素脏区 */
type CanvasDirtyBitmap = Readonly<{
  kind: 'dirty';
  /** 与宿主同尺寸、仅在脏区内绘制候选像素的透明位图 */
  bitmap: HTMLCanvasElement;
  /** 仅包含提交前脏区像素的局部回滚位图 */
  rollback: HTMLCanvasElement;
  /** 宿主与全尺寸位图上的设备像素脏区坐标 */
  region: Readonly<{ x: number; y: number; width: number; height: number }>;
}>;

/** Canvas 增量事务的像素准备结果；脏区完全离屏时仅提交逻辑状态 */
type CanvasIncrementalBitmap =
  | CanvasDirtyBitmap
  | Readonly<{
      kind: 'offscreen';
    }>;

/** 准备一次 Canvas 事务候选位图阶段所需的输入参数 */
type PrepareCanvasBitmapStageInput = Readonly<{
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
}>;

/** Canvas 事务位图准备阶段的结果 */
type PreparedCanvasBitmapStage = Readonly<{
  targetSize: CanvasBitmapSize;
  hostStyle: CanvasHostStyle;
  reuseBitmap: boolean;
  incrementalBitmap: CanvasIncrementalBitmap | undefined;
  bitmap: HTMLCanvasElement | undefined;
  candidateDisplayList: ReadonlyArray<CanvasDisplayItem> | undefined;
  rollbackBitmap: HTMLCanvasElement | undefined;
}>;

/** 仅准备脏区内的候选与回滚位图，并按原绘制顺序重放与脏区相交的顶层图元 */
const createIncrementalBitmap = (input: CreateIncrementalBitmapInput): CanvasIncrementalBitmap => {
  const { host, committedBitmap, snapshot, config, options, hostStyle, time, getImage, update } = input;
  const ratio = getDevicePixelRatio(options.devicePixelRatio);
  const layout = snapshot.scene.layout;
  const { scale, offsetX, offsetY } = calculateMeetFit(layout, host.width / ratio, host.height / ratio);
  const x = Math.floor((offsetX + (update.dirty.x - layout.x) * scale) * ratio) - 2;
  const y = Math.floor((offsetY + (update.dirty.y - layout.y) * scale) * ratio) - 2;
  const maxX = Math.ceil((offsetX + (update.dirty.x + update.dirty.width - layout.x) * scale) * ratio) + 2;
  const maxY = Math.ceil((offsetY + (update.dirty.y + update.dirty.height - layout.y) * scale) * ratio) + 2;
  const region = {
    x: Math.max(0, x),
    y: Math.max(0, y),
    width: Math.max(0, Math.min(host.width, maxX) - Math.max(0, x)),
    height: Math.max(0, Math.min(host.height, maxY) - Math.max(0, y)),
  };
  if (region.width === 0 || region.height === 0) {
    return { kind: 'offscreen' };
  }

  const bitmap = host.ownerDocument.createElement('canvas');
  bitmap.width = host.width;
  bitmap.height = host.height;
  if (bitmap.getContext('2d') === null)
    throw new RetikzRenderError(
      RetikzRenderErrorCode.Runtime,
      'Canvas renderer cannot acquire an incremental 2D context',
    );

  // 以实际提交的设备像素区域反推 Scene 范围，包含取整和抗锯齿扩边内的相邻图元
  const repaintBounds = {
    x: layout.x + (region.x / ratio - offsetX) / scale,
    y: layout.y + (region.y / ratio - offsetY) / scale,
    width: region.width / (ratio * scale),
    height: region.height / (ratio * scale),
  };
  // 保持与全量相同的栅格化，只在复制位图到宿主时裁切
  const primitives = update.items
    .filter(item => boundsRectsIntersect(item.bounds, repaintBounds))
    .map(item => item.primitive);
  renderToCanvas(
    bitmap,
    { ...snapshot.scene, primitives },
    {
      clear: false,
      devicePixelRatio: options.devicePixelRatio,
      time,
      defaultFontFamily: hostStyle.defaultFontFamily,
      currentColor: hostStyle.currentColor,
      resolveCssVar: createHostCssVarResolver(host),
      getImage,
      ...(config.onWarn === undefined ? {} : { onWarn: config.onWarn }),
    },
  );

  const rollback = host.ownerDocument.createElement('canvas');
  rollback.width = region.width;
  rollback.height = region.height;
  const rollbackContext = rollback.getContext('2d');
  if (rollbackContext === null)
    throw new RetikzRenderError(
      RetikzRenderErrorCode.Runtime,
      'Canvas renderer cannot capture the dirty rollback region',
    );

  rollbackContext.drawImage(
    committedBitmap,
    region.x,
    region.y,
    region.width,
    region.height,
    0,
    0,
    region.width,
    region.height,
  );

  return { kind: 'dirty', bitmap, rollback, region };
};

/** 捕获宿主当前像素，供提交失败时回滚恢复 */
const captureBitmap = (host: HTMLCanvasElement): HTMLCanvasElement => {
  const bitmap = host.ownerDocument.createElement('canvas');
  bitmap.width = host.width;
  bitmap.height = host.height;
  const context = bitmap.getContext('2d');
  if (context === null)
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer cannot capture the committed bitmap');

  context.drawImage(host, 0, 0);

  return bitmap;
};

/** 创建基于真实宿主 `<canvas>` 计算样式的惰性 CSS 自定义属性读取器（离屏位图无法直接继承宿主 DOM 变量） */
const createHostCssVarResolver = (host: HTMLCanvasElement): ((name: string) => string | undefined) => {
  let computedStyle: CSSStyleDeclaration | null | undefined;
  return name => {
    if (computedStyle === undefined) {
      computedStyle = typeof getComputedStyle === 'undefined' ? null : getComputedStyle(host);
    }
    const value = computedStyle?.getPropertyValue(name).trim();
    return value && value.length > 0 ? value : undefined;
  };
};

/** 读取宿主当前的计算字体族与 `currentColor`，保持离屏位图与宿主绘制一致 */
export const readCanvasHostStyle = (host: HTMLCanvasElement): CanvasHostStyle => {
  if (typeof getComputedStyle === 'undefined') return {};

  const style = getComputedStyle(host);
  const defaultFontFamily = style.fontFamily.trim();
  const currentColor = style.color.trim();

  return {
    ...(defaultFontFamily.length === 0 ? {} : { defaultFontFamily }),
    ...(currentColor.length === 0 ? {} : { currentColor }),
  };
};

export const getDevicePixelRatio = (devicePixelRatio: number | undefined): number =>
  getCanvasPixelRatio(devicePixelRatio !== undefined ? devicePixelRatio : globalThis.devicePixelRatio);

/** 按场景布局与运行时配置解析目标设备像素尺寸 */
export const calculateCanvasBitmapSize = (
  layout: BoundsRect,
  config: InputRenderRuntimeConfig,
  devicePixelRatio: number | undefined,
): CanvasBitmapSize => {
  const ratio = getDevicePixelRatio(devicePixelRatio);
  const size = calculateDisplaySize(layout, config.width, config.height);

  return {
    width: Math.max(1, Math.round(size.width * ratio)),
    height: Math.max(1, Math.round(size.height * ratio)),
  };
};

/** 将完整场景快照绘制到目标尺寸的候选离屏位图 */
export const createBitmap = (input: CreateBitmapInput): HTMLCanvasElement => {
  const { host, size, snapshot, config, options, hostStyle, time, animationFrame, getImage } = input;
  const bitmap = host.ownerDocument.createElement('canvas');
  bitmap.width = size.width;
  bitmap.height = size.height;
  renderToCanvas(bitmap, animationFrame?.scene ?? prepareRuntimeSceneContent(snapshot.scene), {
    devicePixelRatio: options.devicePixelRatio,
    time,
    ...(animationFrame === undefined
      ? {}
      : {
          rootAnimationTime: animationFrame.resolveRootAnimationTime(time ?? 0),
          includeManualCamera: animationFrame.includeManualCamera,
          resolveCameraTriggerTime: (triggerKey: string) =>
            animationFrame.resolveCameraTriggerTime(triggerKey, time ?? 0),
          resolvePrimitiveAnimation: (id: string | undefined) =>
            animationFrame.resolvePrimitiveAnimation(id, time ?? 0),
        }),
    defaultFontFamily: hostStyle.defaultFontFamily,
    currentColor: hostStyle.currentColor,
    resolveCssVar: createHostCssVarResolver(host),
    getImage,
    ...(config.onWarn === undefined ? {} : { onWarn: config.onWarn }),
  });

  return bitmap;
};

/** 将候选位图同步绘制到宿主画布 */
export const paintBitmap = (host: HTMLCanvasElement, bitmap: HTMLCanvasElement | undefined): void => {
  const context = host.getContext('2d');
  if (context === null)
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer cannot acquire a 2D context');

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, host.width, host.height);
  if (bitmap !== undefined) context.drawImage(bitmap, 0, 0);
};

/** 将全尺寸候选位图或局部回滚位图中的脏区像素复制到目标位图 */
export const paintBitmapRegion = (
  target: HTMLCanvasElement,
  source: HTMLCanvasElement,
  region: CanvasDirtyBitmap['region'],
  sourceKind: 'full' | 'region',
): void => {
  const context = target.getContext('2d');
  if (context === null)
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer cannot acquire a dirty 2D context');

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(region.x, region.y, region.width, region.height);
  const sourceX = sourceKind === 'full' ? region.x : 0;
  const sourceY = sourceKind === 'full' ? region.y : 0;
  context.drawImage(
    source,
    sourceX,
    sourceY,
    region.width,
    region.height,
    region.x,
    region.y,
    region.width,
    region.height,
  );
};

/** 判定复用、增量脏区或全量离屏绘制，并按需捕获回滚像素 */
export const prepareCanvasBitmapStage = (input: PrepareCanvasBitmapStageInput): PreparedCanvasBitmapStage => {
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
  const bitmapSizeStable =
    currentBitmap?.width === targetSize.width &&
    currentBitmap.height === targetSize.height &&
    host.width === targetSize.width &&
    host.height === targetSize.height;
  const hostStyle = readCanvasHostStyle(host);
  const hostStyleStable = isJsonStructurallyEqual(currentHostStyle, hostStyle);
  const reuseBitmap =
    patch?.patches.length === 0 &&
    patch.root === undefined &&
    currentBitmap !== undefined &&
    bitmapSizeStable &&
    currentSnapshot?.scene === snapshot.scene &&
    isJsonStructurallyEqual(currentPaintConfig, config.animation) &&
    hostStyleStable;

  const displayUpdate =
    reuseBitmap || !bitmapSizeStable || !hostStyleStable
      ? undefined
      : prepareDisplayListUpdate(currentDisplayList, patch, rootOf);

  // display list 会拒绝任意层级的 animation，dirty rollback 因而可安全读取 committed bitmap
  const incrementalBitmap =
    displayUpdate !== undefined && currentBitmap !== undefined
      ? createIncrementalBitmap({
          host,
          committedBitmap: currentBitmap,
          snapshot,
          config,
          options,
          hostStyle,
          time: candidateTime,
          getImage,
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
            config,
            options,
            hostStyle,
            time: candidateTime,
            animationFrame,
            getImage,
          });

  const candidateDisplayList = reuseBitmap ? currentDisplayList : (displayUpdate?.items ?? buildDisplayList(snapshot));
  const rollbackBitmap =
    reuseBitmap || incrementalBitmap !== undefined || host.width <= 0 || host.height <= 0
      ? undefined
      : captureBitmap(host);

  return {
    targetSize,
    hostStyle,
    reuseBitmap,
    incrementalBitmap,
    bitmap,
    candidateDisplayList,
    rollbackBitmap,
  };
};
