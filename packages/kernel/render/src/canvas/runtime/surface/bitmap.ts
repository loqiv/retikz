import type { Scene, ScenePrimitive } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import type { InputRenderRuntimeConfig, SceneRuntimeSnapshot } from '../../../_runtime';
import {
  calculateDisplaySize,
  calculateMeetFit,
  getCanvasPixelRatio,
  prepareSceneContent,
  sharePreparedSceneResources,
} from '../../../_shared';
import { RetikzRenderError, RetikzRenderErrorCode } from '../../../error';
import { createHostStyleReader, renderCanvasElement } from '../../emit';
import type { InternalHitTestOptions } from '../../emit';
import type { CanvasImageResolver } from './images';

/** 全量与增量离屏位图需继承的宿主 CSS 绘制样式 */
export type CanvasHostStyle = {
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
  /** 按采样时刻构造完整的虚拟时钟绘制选项 */
  resolveClockOptions: (time: number) => Omit<InternalHitTestOptions, 'context2d' | 'strokeTolerance'>;
};

/** 离屏全量与脏区位图绘制共用的基础输入 */
type InputBitmapRenderBase = {
  host: HTMLCanvasElement;
  snapshot: SceneRuntimeSnapshot;
  config: InputRenderRuntimeConfig;
  hostStyle: CanvasHostStyle;
  time: number | undefined;
  getImage: CanvasImageResolver;
};

type InputCreateBitmap = InputBitmapRenderBase & {
  size: CanvasBitmapSize;
  animationFrame: CanvasAnimationFrame | undefined;
};

type InputCreateDirtyBitmap = InputBitmapRenderBase & {
  committedBitmap: HTMLCanvasElement;
  devicePixelRatio: number | undefined;
  dirtyBounds: BoundsRect;
  selectPrimitives: (repaintBounds: BoundsRect) => Array<ScenePrimitive>;
};

type InputPaintBitmapRegion = {
  region: CanvasDirtyRegion;
  sourceKind: 'full' | 'region';
};

const SCENE_CSS_VAR_CACHE = new WeakMap<Scene, boolean>();

const valueHasCssVar = (value: unknown): boolean => {
  if (typeof value === 'string') return value.includes('var(');
  if (Array.isArray(value)) return value.some(valueHasCssVar);
  if (value !== null && typeof value === 'object') return Object.values(value).some(valueHasCssVar);
  return false;
};

/** 判断场景是否包含需要随宿主样式变更重绘的 CSS 自定义属性（按 Scene 引用缓存） */
export const sceneUsesCssVars = (scene: Scene): boolean => {
  const cached = SCENE_CSS_VAR_CACHE.get(scene);
  if (cached !== undefined) return cached;
  const uses =
    valueHasCssVar(scene.resources.paints) || valueHasCssVar(scene.primitives) || valueHasCssVar(scene.animations);
  SCENE_CSS_VAR_CACHE.set(scene, uses);
  return uses;
};

/** 监听宿主元素、跨越 ShadowRoot 的局部祖先容器及文档根节点的主题属性变更 */
export const observeHostThemeAncestors = (observer: MutationObserver, host: HTMLCanvasElement): void => {
  const observed = new Set<Element>();
  const observeElement = (element: Element | null | undefined) => {
    if (element == null || observed.has(element)) return;
    observed.add(element);
    observer.observe(element, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
    });
  };
  for (let current: Element | null = host; current !== null;) {
    observeElement(current);
    if (current.parentElement !== null) {
      current = current.parentElement;
    } else {
      const root: Node | null = typeof current.getRootNode === 'function' ? current.getRootNode() : null;
      current = root !== null && 'host' in root ? (root.host as Element | null) : null;
    }
  }
  observeElement(host.ownerDocument.documentElement);
};

/** 读取宿主当前的计算 `currentColor`，保持离屏位图与宿主绘制一致 */
export const readCanvasHostStyle = (host: HTMLCanvasElement): CanvasHostStyle => {
  const currentColor = createHostStyleReader(host).readCurrentColor();
  return currentColor === undefined ? {} : { currentColor };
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
  if (animationFrame === undefined) prepareSceneContent(snapshot.scene);
  renderCanvasElement(bitmap, animationFrame?.scene ?? snapshot.scene, {
    ...(animationFrame === undefined ? {} : animationFrame.resolveClockOptions(time ?? 0)),
    time,
    currentColor: hostStyle.currentColor,
    resolveCssVar: createHostStyleReader(host).resolveCssVar,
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
    currentColor: hostStyle.currentColor,
    resolveCssVar: createHostStyleReader(host).resolveCssVar,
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
  input: InputPaintBitmapRegion,
): void => {
  const { region, sourceKind } = input;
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
