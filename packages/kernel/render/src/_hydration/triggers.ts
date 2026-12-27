import type { IRAnimationTrack, Scene } from '@retikz/core';

import { calculateMeetFit, getOwnerWindow, visitSceneAnimations } from '../_shared';
import type { HydrationContext } from './context';
import type { ElementHandlers, HydrationHandlers, RetikzEvent } from './events';
import { isRetikzEvent } from './events';
import { calculateHydrationGeometry } from './geometry';

/** 合并动画事件触发器时的可选钩子 */
type MergeAnimationEventOptions = Readonly<{
  /** 自定义触发指定事件轨道的回调；省略时回退为 `context.animation.restart(id)` */
  onTriggerEvent?: (id: string, eventName: RetikzEvent, context: HydrationContext) => void;
  /** 遇到画布不支持的合法事件名时报告结构化诊断 */
  onUnsupportedEvent?: (hostId: string, eventName: string) => void;
}>;

/** 从动画使用处合并帧驱动画布事件；同一宿主和事件只安装一次触发包装 */
export const mergeAnimationEventHandlers = (
  handlers: HydrationHandlers | undefined,
  visitTracks: (visit: (hostId: string | undefined, tracks: ReadonlyArray<IRAnimationTrack>) => void) => void,
  options?: MergeAnimationEventOptions,
): HydrationHandlers => {
  const triggers = new Map<string, Set<RetikzEvent>>();
  visitTracks((hostId, tracks) => {
    if (hostId === undefined) return;
    for (const { trigger } of tracks) {
      if (typeof trigger !== 'object') continue;
      if (!isRetikzEvent(trigger.onEvent)) {
        options?.onUnsupportedEvent?.(hostId, trigger.onEvent);
        continue;
      }
      let events = triggers.get(hostId);
      if (events === undefined) triggers.set(hostId, (events = new Set()));
      events.add(trigger.onEvent);
    }
  });

  const merged = new Map<string, ElementHandlers>(
    Object.entries(handlers ?? {}).map(([id, elementHandlers]) => [id, { ...elementHandlers }]),
  );
  const triggerHandler = options?.onTriggerEvent;
  for (const [id, events] of triggers) {
    const target = merged.get(id) ?? {};

    for (const eventName of events) {
      const userHandler = target[eventName];
      target[eventName] = (event, context) => {
        if (triggerHandler !== undefined) triggerHandler(id, eventName, context);
        else context.animation.restart(id);
        userHandler?.(event, context);
      };
    }

    merged.set(id, target);
  }

  return Object.fromEntries(merged);
};

/** Scene 中含 `visible` trigger 的 id 集合 */
export const collectVisibleAnimationIds = (scene: Scene): Set<string> => {
  const ids = new Set<string>();
  visitSceneAnimations(scene, (primitive, { hostId }) => {
    if (hostId === undefined || primitive.animations === undefined) return;
    if (primitive.animations.some(track => track.trigger === 'visible')) ids.add(hostId);
  });

  return ids;
};

/** 判断整个宿主渲染表面（如 `<canvas>`）当前 client rect 是否与视口相交 */
export const isSurfaceVisible = (surface: Element): boolean => {
  const view = getOwnerWindow(surface);
  if (view === undefined) return false;

  const rect = surface.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  const docEl = surface.ownerDocument.documentElement;
  const viewportWidth = view.innerWidth || docEl.clientWidth;
  const viewportHeight = view.innerHeight || docEl.clientHeight;

  return rect.right >= 0 && rect.bottom >= 0 && rect.left <= viewportWidth && rect.top <= viewportHeight;
};

/** 判断某 id 的 Scene 聚合 bbox 投到宿主画布 client rect 后是否与 viewport 相交 */
export const isAnimationIdVisible = (surface: Element, scene: Scene, id: string): boolean => {
  const view = getOwnerWindow(surface);
  if (view === undefined) return false;

  const geometry = calculateHydrationGeometry(scene, id);
  if (!geometry) return false;

  const rect = surface.getBoundingClientRect();
  const { layout } = scene;
  const { scale, offsetX, offsetY } = calculateMeetFit(layout, rect.width, rect.height);
  if (!Number.isFinite(scale) || scale <= 0) return false;

  const left = rect.left + offsetX + (geometry.bounds.x - layout.x) * scale;
  const top = rect.top + offsetY + (geometry.bounds.y - layout.y) * scale;
  const right = left + geometry.bounds.width * scale;
  const bottom = top + geometry.bounds.height * scale;
  const docEl = surface.ownerDocument.documentElement;
  const viewportWidth = view.innerWidth || docEl.clientWidth;
  const viewportHeight = view.innerHeight || docEl.clientHeight;

  return right >= 0 && bottom >= 0 && left <= viewportWidth && top <= viewportHeight;
};
