import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import {
  AnimationProperty,
  AnimationTrackSchema,
  AnimationTransformProperty,
  AnimationTriggerEvent,
  ElementAnimationTrackSchema,
  NodeSchema,
  SceneAnimationTrackSchema,
  SceneSchema,
} from '../../src/schemas';
import { EventTriggerSchema } from '../../src/schemas/scene/animation';

describe('动画关键帧的作者顺序', () => {
  it('接受相同时间的多帧，并保持该时刻的作者顺序', () => {
    const track = {
      property: 'translateX',
      duration: 100,
      keyframes: [
        { at: 0, value: 0 },
        { at: 0.5, value: 20 },
        { at: 0.5, value: 30 },
        { at: 1, value: 40 },
      ],
    };

    expect(AnimationTrackSchema.parse(track)).toEqual(track);
  });

  it('拒绝时间倒序并定位到轨道的关键帧集合', () => {
    const result = AnimationTrackSchema.safeParse({
      property: 'translateX',
      duration: 100,
      keyframes: [
        { at: 1, value: 10 },
        { at: 0, value: 0 },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['keyframes'] }));
  });
});

describe('场景与元素动画轨道分离及 onEvent 词表', () => {
  const opacityTrack = { property: 'opacity' as const, duration: 100, keyframes: [{ at: 0, value: 0 }] };
  const viewBoxTrack = {
    property: 'viewBox' as const,
    duration: 200,
    keyframes: [{ at: 0, value: [0, 0, 100, 100] as [number, number, number, number] }],
  };

  it('元素级动画拒绝 viewBox，场景根级动画仅接受 viewBox', () => {
    expect(ElementAnimationTrackSchema.safeParse(opacityTrack).success).toBe(true);
    expect(ElementAnimationTrackSchema.safeParse(viewBoxTrack).success).toBe(false);
    expect(SceneAnimationTrackSchema.safeParse(viewBoxTrack).success).toBe(true);
    expect(SceneAnimationTrackSchema.safeParse(opacityTrack).success).toBe(false);

    expect(NodeSchema.safeParse({ type: 'node', animations: [viewBoxTrack] }).success).toBe(false);
    expect(SceneSchema.safeParse({ version: 1, type: 'scene', children: [], animations: [opacityTrack] }).success).toBe(
      false,
    );
    expect(SceneSchema.safeParse({ version: 1, type: 'scene', children: [], animations: [viewBoxTrack] }).success).toBe(
      true,
    );
  });

  it('EventTriggerSchema.onEvent 在 JSON Schema 中暴露内置交互事件词表并兼容自定义事件名', () => {
    for (const event of Object.values(AnimationTriggerEvent)) {
      expect(EventTriggerSchema.safeParse({ onEvent: event }).success).toBe(true);
    }
    expect(EventTriggerSchema.safeParse({ onEvent: 'customEvent' }).success).toBe(true);
    expect(EventTriggerSchema.safeParse({ onEvent: '   ' }).success).toBe(false);

    const json = toJSONSchema(EventTriggerSchema, { io: 'input' }) as unknown as {
      properties: { onEvent: { anyOf?: Array<{ enum?: Array<string> }> } };
    };
    expect(json.properties.onEvent.anyOf?.[0]?.enum).toEqual(Object.values(AnimationTriggerEvent));
  });
});

it('AnimationProperty 组合包含全部 AnimationTransformProperty 成员', () => {
  for (const [key, value] of Object.entries(AnimationTransformProperty)) {
    expect(AnimationProperty[key as keyof typeof AnimationTransformProperty]).toBe(value);
  }
});

it('解析时只冻结输出的根动画数组，不冻结作者传入的数组', () => {
  const animations = [{ property: 'viewBox' as const, duration: 100, keyframes: [{ at: 0, value: [0, 0, 100, 100] }] }];
  const scene = SceneSchema.parse({ version: 1, type: 'scene', children: [], animations });

  expect(scene.animations).toHaveLength(1);
  expect(Object.isFrozen(scene.animations)).toBe(true);
  expect(Object.isFrozen(animations)).toBe(false);
});
