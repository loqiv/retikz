import type { Scene, ScenePrimitive } from '@retikz/core';
import { readPropertyPath } from '@retikz/foundation';
import type { JsonObject, PropertyPath } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import type { RenderMode } from '../_runtime';
import { calculateMeetFit } from '../_shared';
import type { HydrationGeometry } from './geometry';
import { calculateGeometryAtPaths, calculateHydrationGeometry } from './geometry';

/**
 * 事件回调中按元素 ID 控制动画播放的句柄
 * @description 省略 `id` 时默认控制当前命中的元素；传入 `id` 时可跨元素联动控制其他具名元素。在未启用动画的环境中各方法为空操作
 */
export type HydrationAnimationControls = {
  /** 开始或继续播放目标元素的动画 */
  play: (id?: string) => void;
  /** 暂停目标元素的动画并停在当前帧 */
  pause: (id?: string) => void;
  /** 从起点重新播放目标元素的动画 */
  restart: (id?: string) => void;
  /** 停止目标元素的动画并恢复静止状态 */
  stop: (id?: string) => void;
  /** 跳转到指定播放时刻（毫秒） */
  seek: (timeMs: number, id?: string) => void;
};

/**
 * 交互事件回调的第二个参数，提供渲染后端无关的运行时上下文
 * @description 回调触发时始终传入完整上下文对象；缺少场景或运行时信息时表现为可选字段省略与 `animation` 方法空操作
 */
export type HydrationContext = {
  /** 命中的语义元素 ID；同一 ID 下的多个平铺图元聚合视为同一个元素 */
  id: string;
  /** 命中元素携带的业务元数据；未声明或无场景对象时为 `undefined` */
  meta?: JsonObject;
  /** 当前渲染后端模式 */
  renderer: RenderMode;
  /** 命中的 DOM 元素；SVG 模式下为对应的 `data-retikz-id` 元素，Canvas 模式下恒为 `null` */
  element: Element | null;
  /** 图表根容器元素（`<svg>` 或 `<canvas>`） */
  root: Element;
  /** 指针在场景坐标系中的坐标；非指针事件为 `null` */
  point: {
    /** 指针逆映射到场景后的横坐标 */
    x: number;
    /** 指针逆映射到场景后的纵坐标 */
    y: number;
  } | null;
  /** 语义元素的聚合几何信息（并集包围盒与中心）；无场景对象时为 `undefined` */
  geometry?: HydrationGeometry;
  /** 动画控制句柄（默认作用于当前命中元素，传 ID 可控制其他元素）；无动画运行时各方法为空操作 */
  animation: HydrationAnimationControls;
  /** 当前渲染的场景对象；独立水合且未传入场景时为 `undefined` */
  scene?: Scene;
};

/** 命中元素后构造事件上下文的内部回调 */
export type HydrationContextBuilder = (event: Event, id: string) => HydrationContext;

/** 构造水合上下文所需的后端数据与解析回调 */
type InputHydrationContextBuilder = {
  /** 当前渲染后端 */
  renderer: RenderMode;
  /** 图形根容器元素 */
  root: Element;
  /** 当前快照对应的场景 */
  scene: Scene;
  /** 按公开 ID 聚合图元路径的解析器；省略时回退按场景 ID 扫描 */
  resolvePrimitivePaths?: (id: string) => ReadonlyArray<PropertyPath> | undefined;
  /** 解析命中的 DOM 元素；Canvas 后端返回 `null` */
  resolveElement: (event: Event, id: string) => Element | null;
  /** 将指针事件坐标逆映射为场景坐标；非指针事件返回 `null` */
  resolvePoint: (event: Event) => HydrationContext['point'];
  /** 根据命中 ID 与事件构造动画控制句柄 */
  makeAnimation: (defaultId: string, event: Event) => HydrationAnimationControls;
};

/** 各方法皆 no-op 的动画控制（无 scene / runtime 时用） */
export const noopAnimationControls: HydrationAnimationControls = {
  play: () => undefined,
  pause: () => undefined,
  restart: () => undefined,
  stop: () => undefined,
  seek: () => undefined,
};

/** 深度优先搜索首个匹配 id 的图元元数据（同 id 共享）；未命中返回 `undefined` */
const findSceneMeta = (scene: Scene, id: string): JsonObject | undefined => {
  const findMetaInPrimitives = (prims: ReadonlyArray<ScenePrimitive>): JsonObject | undefined => {
    for (const prim of prims) {
      if (prim.id === id && prim.meta !== undefined) return prim.meta;
      if (prim.type === 'group') {
        const found = findMetaInPrimitives(prim.children);
        if (found !== undefined) return found;
      }
    }

    return undefined;
  };

  return findMetaInPrimitives(scene.primitives);
};

/** 创建将指针视口坐标逆映射为场景坐标的投影函数；非指针事件或退化尺寸返回 `null` */
export const makeLayoutPointProjector =
  (root: Element, layout: BoundsRect) =>
  (event: Event): HydrationContext['point'] => {
    const mouse = event as MouseEvent;
    if (typeof mouse.clientX !== 'number') return null;

    const rect = root.getBoundingClientRect();
    const { scale, offsetX, offsetY } = calculateMeetFit(layout, rect.width, rect.height);
    if (!Number.isFinite(scale) || scale <= 0) return null;

    return {
      x: (mouse.clientX - rect.left - offsetX) / scale + layout.x,
      y: (mouse.clientY - rect.top - offsetY) / scale + layout.y,
    };
  };

/** 组装 `buildContext`：根据当前快照 `scene` 与后端专有回调构造完整的 `HydrationContext` */
export const makeHydrationContextBuilder = (input: InputHydrationContextBuilder): HydrationContextBuilder => {
  const { renderer, root, scene, resolvePrimitivePaths, resolveElement, resolvePoint, makeAnimation } = input;

  const findMetaAtPaths = (paths: ReadonlyArray<PropertyPath>): JsonObject | undefined => {
    for (const path of paths) {
      const primitive = readPropertyPath(scene, path) as ScenePrimitive | undefined;
      if (primitive?.meta !== undefined) return primitive.meta;
    }

    return undefined;
  };

  return (event, id) => {
    const primitivePaths = resolvePrimitivePaths?.(id);

    return {
      id,
      meta: primitivePaths === undefined ? findSceneMeta(scene, id) : findMetaAtPaths(primitivePaths),
      renderer,
      element: resolveElement(event, id),
      root,
      point: resolvePoint(event),
      geometry:
        primitivePaths === undefined
          ? calculateHydrationGeometry(scene, id)
          : calculateGeometryAtPaths(scene, primitivePaths),
      animation: makeAnimation(id, event),
      scene,
    };
  };
};
