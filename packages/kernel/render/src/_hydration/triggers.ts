import type { CanonicalAnimationTrack } from '@retikz/core';

import type { HydrationContext } from './context';
import type { ElementHandlers, HydrationHandlers, RetikzEvent } from './events';
import { isRetikzEvent } from './events';

type MergeAnimationEventOptions = {
  /** 自定义触发指定事件轨道的回调；省略时回退为 `context.animation.restart(id)` */
  onTriggerEvent?: (id: string, eventName: RetikzEvent, context: HydrationContext) => void;
  /** 遇到画布不支持的合法事件名时报告结构化诊断 */
  onUnsupportedEvent?: (hostId: string, eventName: string) => void;
};

/** 从动画使用处合并帧驱动画布事件；同一宿主和事件只安装一次触发包装 */
export const mergeAnimationEventHandlers = (
  handlers: HydrationHandlers | undefined,
  visitTracks: (visit: (hostId: string | undefined, tracks: ReadonlyArray<CanonicalAnimationTrack>) => void) => void,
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
