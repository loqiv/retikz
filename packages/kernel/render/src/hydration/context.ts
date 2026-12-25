import type { Scene, ScenePrimitive } from '@retikz/core';
import { readPropertyPath } from '@retikz/foundation';
import type { JsonObject, PropertyPath } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import { calculateMeetFit } from '../_shared';
import type { IdClockRegistry } from '../animation/_internal';
import type { RenderMode } from '../runtime';
import type { HydrationGeometry } from './geometry';
import { calculateHydrationGeometry, geometryAtPaths } from './geometry';

/** stop 落 settled 用的 seek 时刻：远超任何有限动画时长，使 evaluateTrack fill-forward 到末态 */
const SETTLED_SEEK_MS = Number.MAX_SAFE_INTEGER;

/** scene 级时钟句柄（rAF 共享时钟） */
type ClockHandle = { play: () => void; pause: () => void; seek: (timeMs: number) => void } | undefined;

/**
 * handler 内的动画控制（缺省作用于命中元素，传 id 控别的元素）
 * @description SVG 与 Canvas 都按公开 id 聚合同一 semantic owner 的全部 primitive occurrence；显式 id 控制对应聚合集合，
 *   缺省控制当前命中 owner。Canvas 在 scene 级 coarse clock 上为每个 occurrence 维护独立虚拟时钟；无 runtime / scene
 *   时各方法 no-op
 */
export type HydrationAnimationControls = {
  /** 播放 / 继续（manual track 或已暂停的） */
  play: (id?: string) => void;
  /** 暂停（保留当前时刻） */
  pause: (id?: string) => void;
  /** 从头重播 */
  restart: (id?: string) => void;
  /** 停止并回 settled 终态 */
  stop: (id?: string) => void;
  /** 跳到时刻（毫秒） */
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

/** 命中 id 后构造上下文：控制器恒以 `handler(event, buildContext(event, id))` 调用 */
export type HydrationContextBuilder = (event: Event, id: string) => HydrationContext;

/** createCanvasIdAnimationControls 的运行时选项（registry + 时钟 + 重绘） */
export type CanvasIdAnimationControlsOptions = {
  /** 按 id 的虚拟时钟登记表 */
  registry: IdClockRegistry;
  /** 当前全局时钟时刻（毫秒）；缺时钟时返回 0 */
  clockTime: () => number;
  /** 确保 rAF 时钟在跑（play / restart / seek 后调用，使有效时刻推进） */
  ensurePlaying: () => void;
  /** 立即按当前状态重绘一帧（pause / stop 即时反映；时钟在跑时可省，但调用幂等无害） */
  renderFrame: () => void;
  /** 命中元素 id（`id` 省略时默认作用于它） */
  defaultId: string;
  /** 显式 public id 对应的一个或多个 occurrence clock key，未知 id 返回 undefined */
  resolveIds?: (id: string) => ReadonlyArray<string> | undefined;
};

/** createContextBuilder 的 renderer 专有选项片段 */
export type HydrationContextBuilderOptions = {
  /** 渲染后端 */
  renderer: RenderMode;
  /** figure 根（svg root / canvas） */
  root: Element;
  /**
   * 当前 Scene；缺省 → meta / geometry / scene 字段缺省、animation no-op（standalone 最小 context）。
   * 传 getter（`() => Scene`）支持 live scene——mount 后 `update()` 换图时每次命中读最新 Scene
   */
  scene?: Scene | (() => Scene | undefined);
  /** 会话拓扑按 public id 聚合的 occurrence paths；缺省继续按持久 Scene id 查询 */
  resolvePrimitivePaths?: (id: string) => ReadonlyArray<PropertyPath> | undefined;
  /** 命中 DOM 元素定位（svg = closest；canvas = () => null） */
  resolveElement: (event: Event, id: string) => Element | null;
  /** 指针逆映射到 scene user units（非指针事件 → null） */
  resolvePoint: (event: Event) => HydrationContext['point'];
  /** 据命中 id 与事件造动画控制（缺省作用于命中 occurrence）；无 runtime → noopAnimationControls */
  makeAnimation: (defaultId: string, event: Event) => HydrationAnimationControls;
};

/** 按 topology 选定的 occurrence paths 读取首个 provenance */
const metaAtPaths = (scene: Scene, paths: ReadonlyArray<PropertyPath>): JsonObject | undefined => {
  for (const path of paths) {
    const primitive = readPropertyPath(scene, path) as ScenePrimitive | undefined;
    const meta = primitive?.meta;
    if (meta !== undefined) return meta;
  }

  return undefined;
};

/** 转义属性选择器值（防 id 含引号 / 反斜杠破坏选择器） */
const escapeAttr = (value: string): string => value.replace(/["\\]/g, '\\$&');

/** 各方法皆 no-op 的动画控制（无 scene / runtime 时用） */
export const noopAnimationControls: HydrationAnimationControls = {
  play: () => undefined,
  pause: () => undefined,
  restart: () => undefined,
  stop: () => undefined,
  seek: () => undefined,
};

/** 深度优先搜索首个匹配 id 的图元元数据（同 id 共享）；未命中返回 `undefined` */
export const findSceneMeta = (scene: Scene, id: string): JsonObject | undefined => {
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

/**
 * SVG per-id 动画控制：查 `[data-retikz-id]` + `[data-retikz-animation-owner]` 全部命中元素的 `getAnimations()`
 * @description 覆盖元素自身的 CSS load 动画 / WAAPI 交互动画、以及承载 transform / camera 的 wrapper `<g>`（无
 *   `data-retikz-id`、但有 `data-retikz-animation-owner`）。`getAnimations` 同时返回 CSSAnimation + WAAPI，配
 *   owner 属性定位最完整。`defaultId` = 命中元素 id（`id` 省略时用它）。缺 `getAnimations` 的环境优雅退化为空
 */
export const createSvgAnimationControls = (
  root: Element,
  defaultId: string,
  resolveAdditionalElements?: (id: string) => ReadonlyArray<Element>,
): HydrationAnimationControls => {
  const animationsFor = (id: string): Array<Animation> => {
    const escaped = escapeAttr(id);
    const elements = new Set<Element>(
      root.querySelectorAll(`[data-retikz-id="${escaped}"],[data-retikz-animation-owner="${escaped}"]`),
    );

    for (const element of resolveAdditionalElements?.(id) ?? []) elements.add(element);
    const out: Array<Animation> = [];
    elements.forEach(element => {
      const getAnimations = (element as Element & { getAnimations?: () => Array<Animation> }).getAnimations;
      if (typeof getAnimations === 'function') out.push(...getAnimations.call(element));
    });

    return out;
  };

  const forEach = (id: string | undefined, fn: (animation: Animation) => void): void => {
    for (const animation of animationsFor(id ?? defaultId)) {
      try {
        fn(animation);
      } catch {
        // infinite track 的 finish() 等会抛 InvalidStateError——逐个 try 隔离，不连累其余动画
      }
    }
  };

  return {
    play: id => forEach(id, animation => animation.play()),
    pause: id => forEach(id, animation => animation.pause()),
    restart: id =>
      forEach(id, animation => {
        animation.cancel();
        animation.play();
      }),
    stop: id => forEach(id, animation => animation.finish()),
    seek: (timeMs, id) =>
      forEach(id, animation => {
        animation.currentTime = timeMs;
      }),
  };
};

/**
 * Canvas 未提供 per-occurrence registry 时的 coarse 降级控制（仅此路径忽略 id 参数）
 * @description restart 走 `seek(0)+play`。无时钟 → no-op。
 *   `stop` 落 **settled 末态**（与 SVG `finish` / per-id `stop` 一致，非定格当前帧）：scene 级时钟无 per-id
 *   skip 机制，故 seek 到远超任何有限动画时长处让各 track fill-forward 到末态，再 pause 定格。无限循环动画无
 *   settled 末态（与 SVG `finish` 同样语义未定），会落在循环某相位
 */
export const createClockAnimationControls = (clock: ClockHandle): HydrationAnimationControls => {
  if (!clock) return noopAnimationControls;

  return {
    play: () => clock.play(),
    pause: () => clock.pause(),
    restart: () => {
      clock.seek(0);
      clock.play();
    },
    stop: () => {
      clock.seek(SETTLED_SEEK_MS);
      clock.pause();
    },
    seek: timeMs => clock.seek(timeMs),
  };
};

/**
 * Canvas per-id 动画控制：在 scene 级单 rAF 时钟之上经 IdClockRegistry 给每个 id 叠加独立虚拟时钟
 * @description `ctx.animation.restart(id)` 等作用于该 public id 聚合的全部 occurrence（缺省命中 owner）：登记表记
 *   offset / pause / active / stop，`drawScene` 经 `resolvePrimitiveAnimation` 折算各 occurrence 有效时刻。play / restart /
 *   seek 后确保时钟在跑；每次操作后重绘一帧
 */
export const createCanvasIdAnimationControls = (
  options: CanvasIdAnimationControlsOptions,
): HydrationAnimationControls => {
  const { registry, clockTime, ensurePlaying, renderFrame, defaultId, resolveIds } = options;

  const targets = (id: string | undefined): ReadonlyArray<string> => {
    if (id === undefined) return resolveIds?.(defaultId) ?? [defaultId];
    return resolveIds === undefined ? [id] : (resolveIds(id) ?? []);
  };

  return {
    play: id => {
      for (const target of targets(id)) registry.play(target, clockTime());
      ensurePlaying();
      renderFrame();
    },
    pause: id => {
      for (const target of targets(id)) registry.pause(target, clockTime());
      renderFrame();
    },
    restart: id => {
      for (const target of targets(id)) registry.restart(target, clockTime());
      ensurePlaying();
      renderFrame();
    },
    stop: id => {
      for (const target of targets(id)) registry.stop(target);
      renderFrame();
    },
    seek: (timeMs, id) => {
      for (const target of targets(id)) registry.seek(target, timeMs, clockTime());
      ensurePlaying();
      renderFrame();
    },
  };
};

/**
 * 经 scene layout 逆 meet-fit 把指针 client 像素映射成 scene user units（svg / canvas 共用口径）
 * @description 读 `root.getBoundingClientRect()` 降到局部 CSS 像素，去 letterbox offset、除 scale、加 layout origin
 *   （镜像 canvas `clientToScene` / `preserveAspectRatio=meet`）。非指针事件（无 clientX）/ 退化尺寸 → null
 */
export const createLayoutPointProjector =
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

/**
 * 组装 `buildContext`：命中 id → 完整 `HydrationContext`
 * @description renderer 无关骨架——meta / geometry 经 scene 按 id 聚合查询；element / point / animation 由 `sources`
 *   注入的 renderer 专有片段提供。无 scene → meta / geometry / scene 缺省。context 永远完整对象（绝不 undefined）
 */
export const createContextBuilder = (sources: HydrationContextBuilderOptions): HydrationContextBuilder => {
  const { renderer, root, scene, resolvePrimitivePaths, resolveElement, resolvePoint, makeAnimation } = sources;

  return (event, id) => {
    const currentScene = typeof scene === 'function' ? scene() : scene;
    const primitivePaths = resolvePrimitivePaths?.(id);

    return {
      id,
      meta: currentScene
        ? primitivePaths === undefined
          ? findSceneMeta(currentScene, id)
          : metaAtPaths(currentScene, primitivePaths)
        : undefined,
      renderer,
      element: resolveElement(event, id),
      root,
      point: resolvePoint(event),
      geometry: currentScene
        ? primitivePaths === undefined
          ? calculateHydrationGeometry(currentScene, id)
          : geometryAtPaths(currentScene, primitivePaths)
        : undefined,
      animation: makeAnimation(id, event),
      scene: currentScene,
    };
  };
};
