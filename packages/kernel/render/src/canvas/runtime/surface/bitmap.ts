import type { Scene, ScenePrimitive } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import type { InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../../../_runtime';
import {
  calculateDisplaySize,
  calculateMeetFit,
  getCanvasPixelRatio,
  prepareRuntimeSceneContent,
  sharePreparedSceneResources,
} from '../../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../../error';
import { renderCanvasElement } from '../../emit';
import type { PrimitiveAnimationResolution } from '../../emit';
import type { CanvasImageResolver } from './images';

/** 全量与增量离屏位图需继承的宿主 CSS 绘制样式 */
export type CanvasHostStyle = {
  defaultFontFamily?: string;
  currentColor?: string;
};

/** Canvas 提交的目标设备像素尺寸 */
export type CanvasBitmapSize = { width: number; height: number };

type CanvasDirtyRegion = { x: number; y: number; width: number; height: number };

/** Canvas 增量事务使用的候选像素、回滚像素与设备像素脏区 */
type CanvasDirtyBitmap = {
  kind: 'dirty';
  /** 与宿主同尺寸、仅在脏区内绘制候选像素的透明位图 */
  bitmap: HTMLCanvasElement;
  /** 仅包含提交前脏区像素的局部回滚位图 */
  rollback: HTMLCanvasElement;
  /** 宿主与全尺寸位图上的设备像素脏区坐标 */
  region: CanvasDirtyRegion;
};

/** Canvas 增量事务的像素准备结果；脏区完全离屏时仅提交逻辑状态 */
export type CanvasIncrementalBitmap = CanvasDirtyBitmap | { kind: 'offscreen' };

/** Canvas 动画帧提供给离屏/宿主位图绘制的最小时间解析契约 */
export type CanvasAnimationFrame = {
  /** 图元 ID 已替换为渲染器私有令牌的场景对象 */
  scene: Scene;
  /** 将全局时钟时刻换算为场景根时间线时刻 */
  resolveRootAnimationTime: (time: number) => number;
  /** 是否允许根镜头动画采样 `manual` 触发轨道 */
  includeManualCamera: boolean;
  /** 按场景根镜头触发器键解析有效采样时刻 */
  resolveCameraTriggerTime: (triggerKey: string, time: number) => number | undefined;
  /** 按图元私有令牌解析当前帧的动画求值方式 */
  resolvePrimitiveAnimation: (id: string | undefined, time: number) => PrimitiveAnimationResolution;
};

type InputCreateBitmap = {
  host: HTMLCanvasElement;
  size: CanvasBitmapSize;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  hostStyle: CanvasHostStyle;
  time: number | undefined;
  animationFrame: CanvasAnimationFrame | undefined;
  getImage: CanvasImageResolver;
};

type InputCreateDirtyBitmap = {
  host: HTMLCanvasElement;
  committedBitmap: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  devicePixelRatio: number | undefined;
  hostStyle: CanvasHostStyle;
  time: number | undefined;
  getImage: CanvasImageResolver;
  dirtyBounds: BoundsRect;
  selectPrimitives: (repaintBounds: BoundsRect) => Array<ScenePrimitive>;
};

type InputPaintBitmapRegion = {
  region: CanvasDirtyRegion;
  sourceKind: 'full' | 'region';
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

/** 解析有效设备像素比 */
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

/** 捕获宿主当前像素，供提交失败时回滚恢复 */
export const captureBitmap = (host: HTMLCanvasElement): HTMLCanvasElement => {
  const bitmap = host.ownerDocument.createElement('canvas');
  bitmap.width = host.width;
  bitmap.height = host.height;
  const context = bitmap.getContext('2d');
  if (context === null) {
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer cannot capture the committed bitmap');
  }

  context.drawImage(host, 0, 0);
  return bitmap;
};

/** 将完整场景快照绘制到目标尺寸的候选离屏位图 */
export const createBitmap = (input: InputCreateBitmap): HTMLCanvasElement => {
  const { host, size, snapshot, config, hostStyle, time, animationFrame, getImage } = input;
  const bitmap = host.ownerDocument.createElement('canvas');
  bitmap.width = size.width;
  bitmap.height = size.height;
  renderCanvasElement(bitmap, animationFrame?.scene ?? prepareRuntimeSceneContent(snapshot.scene), {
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

/** 仅准备脏区内的候选与回滚位图，并按原绘制顺序重放与脏区相交的顶层图元 */
export const createDirtyBitmap = (input: InputCreateDirtyBitmap): CanvasIncrementalBitmap => {
  const {
    host,
    committedBitmap,
    snapshot,
    config,
    devicePixelRatio,
    hostStyle,
    time,
    getImage,
    dirtyBounds,
    selectPrimitives,
  } = input;
  const ratio = getDevicePixelRatio(devicePixelRatio);
  const layout = snapshot.scene.layout;
  const { scale, offsetX, offsetY } = calculateMeetFit(layout, host.width / ratio, host.height / ratio);
  const x = Math.floor((offsetX + (dirtyBounds.x - layout.x) * scale) * ratio) - 2;
  const y = Math.floor((offsetY + (dirtyBounds.y - layout.y) * scale) * ratio) - 2;
  const maxX = Math.ceil((offsetX + (dirtyBounds.x + dirtyBounds.width - layout.x) * scale) * ratio) + 2;
  const maxY = Math.ceil((offsetY + (dirtyBounds.y + dirtyBounds.height - layout.y) * scale) * ratio) + 2;
  const region: CanvasDirtyRegion = {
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
  if (bitmap.getContext('2d') === null) {
    throw new RetikzRenderError(
      RetikzRenderErrorCode.Runtime,
      'Canvas renderer cannot acquire an incremental 2D context',
    );
  }

  // 以实际提交的设备像素区域反推 Scene 范围，包含取整和抗锯齿扩边内的相邻图元
  const repaintBounds: BoundsRect = {
    x: layout.x + (region.x / ratio - offsetX) / scale,
    y: layout.y + (region.y / ratio - offsetY) / scale,
    width: region.width / (ratio * scale),
    height: region.height / (ratio * scale),
  };
  const primitives = selectPrimitives(repaintBounds);
  renderCanvasElement(bitmap, sharePreparedSceneResources(snapshot.scene, { ...snapshot.scene, primitives }), {
    clear: false,
    time,
    defaultFontFamily: hostStyle.defaultFontFamily,
    currentColor: hostStyle.currentColor,
    resolveCssVar: createHostCssVarResolver(host),
    getImage,
    ...(config.onWarn === undefined ? {} : { onWarn: config.onWarn }),
  });

  const rollback = host.ownerDocument.createElement('canvas');
  rollback.width = region.width;
  rollback.height = region.height;
  const rollbackContext = rollback.getContext('2d');
  if (rollbackContext === null) {
    throw new RetikzRenderError(
      RetikzRenderErrorCode.Runtime,
      'Canvas renderer cannot capture the dirty rollback region',
    );
  }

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

/** 将候选位图同步绘制到宿主画布 */
export const paintBitmap = (host: HTMLCanvasElement, bitmap: HTMLCanvasElement | undefined): void => {
  const context = host.getContext('2d');
  if (context === null) {
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer cannot acquire a 2D context');
  }

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, host.width, host.height);
  if (bitmap !== undefined) context.drawImage(bitmap, 0, 0);
};

/** 将全尺寸候选位图或局部回滚位图中的脏区像素复制到目标位图 */
export const paintBitmapRegion = (
  target: HTMLCanvasElement,
  source: HTMLCanvasElement,
  options: InputPaintBitmapRegion,
): void => {
  const { region, sourceKind } = options;
  const context = target.getContext('2d');
  if (context === null) {
    throw new RetikzRenderError(RetikzRenderErrorCode.Runtime, 'Canvas renderer cannot acquire a dirty 2D context');
  }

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
