import type { ValueOf } from '@retikz/foundation';
import {
  createOpenStringSchema,
  NormalizedFractionSchema,
  PositiveNumberSchema,
  NonNegativeNumberSchema,
} from '@retikz/foundation';
import { union, tuple, number, strictObject, discriminatedUnion, enum as zodEnum, array, literal } from 'zod';
import type { infer as ZodInfer, ZodType } from 'zod';

import { CenterAnchor, Anchor } from '../../shared';
import { StrokeWidthSchema, StrokeDashOffsetSchema } from '../style/graphic';
import { CssColorSchema, OpacitySchema } from '../style/primitives';
import { StrokeTokenRefSchema } from '../style/tokens';

/** 内置变换类可动画属性通道 */
export const AnimationTransformProperty = {
  /** 水平平移量 */
  TranslateX: 'translateX',
  /** 垂直平移量 */
  TranslateY: 'translateY',
  /** 旋转角度（支点由轨道级 `origin` 指定，默认取元素几何中心） */
  Rotate: 'rotate',
  /** 均匀缩放比例（支点由轨道级 `origin` 指定，默认取元素几何中心） */
  Scale: 'scale',
  /** 水平单轴缩放比例（支点由轨道级 `origin` 指定，默认取元素几何中心） */
  ScaleX: 'scaleX',
  /** 垂直单轴缩放比例（支点由轨道级 `origin` 指定，默认取元素几何中心） */
  ScaleY: 'scaleY',
} as const;

/** 内置变换类可动画属性通道名联合 */
export type AnimationTransformProperty = ValueOf<typeof AnimationTransformProperty>;

/** 内置可动画属性通道 */
export const AnimationProperty = {
  /** 整体不透明度 */
  Opacity: 'opacity',
  /** 填充不透明度 */
  FillOpacity: 'fillOpacity',
  /** 描边不透明度 */
  StrokeOpacity: 'strokeOpacity',
  /** 虚线描边偏移量 */
  DashOffset: 'dashOffset',
  /** 填充颜色 */
  Fill: 'fill',
  /** 描边颜色 */
  Stroke: 'stroke',
  /** 描边线宽 */
  StrokeWidth: 'strokeWidth',
  ...AnimationTransformProperty,
  /** 路径绘制进度，范围 `[0, 1]` */
  PathDraw: 'pathDraw',
  /** 镜头视口，仅可用于场景根级动画 */
  ViewBox: 'viewBox',
} as const;

/** 内置可动画属性通道名联合 */
export type AnimationProperty = ValueOf<typeof AnimationProperty>;

/** 具名缓动预设（与 CSS 缓动关键字一致）；轨道或关键帧也可使用三次贝塞尔四元组 */
export const AnimationEasing = {
  Linear: 'linear',
  Ease: 'ease',
  EaseIn: 'ease-in',
  EaseOut: 'ease-out',
  EaseInOut: 'ease-in-out',
} as const;

/** 缓动预设名联合 */
export type AnimationEasing = ValueOf<typeof AnimationEasing>;

/** 每次迭代的播放方向（与 Web Animations / CSS `animation-direction` 语义一致） */
export const AnimationDirection = {
  Normal: 'normal',
  Reverse: 'reverse',
  Alternate: 'alternate',
  AlternateReverse: 'alternate-reverse',
} as const;

/** 播放方向名联合 */
export type AnimationDirection = ValueOf<typeof AnimationDirection>;

/** 动画活动区间外的取值保持方式（与 Web Animations / CSS `animation-fill-mode` 语义一致） */
export const AnimationFill = {
  None: 'none',
  Forwards: 'forwards',
  Backwards: 'backwards',
  Both: 'both',
} as const;

/** 填充模式名联合 */
export type AnimationFill = ValueOf<typeof AnimationFill>;

/** 内置动画播放触发方式关键字 */
export const AnimationTrigger = { Load: 'load', Visible: 'visible', Manual: 'manual' } as const;

/** 触发器关键字联合（不含 { onEvent } 对象形态） */
export type AnimationTrigger = ValueOf<typeof AnimationTrigger>;

/** 内置交互事件触发词表（与渲染层语义事件名一致） */
export const AnimationTriggerEvent = {
  /** 单击 */
  Click: 'click',
  /** 双击 */
  DoubleClick: 'doubleClick',
  /** 右键 */
  RightClick: 'rightClick',
  /** 指针按下 */
  PointerDown: 'pointerDown',
  /** 指针抬起 */
  PointerUp: 'pointerUp',
  /** 指针移动 */
  PointerMove: 'pointerMove',
  /** 指针进入图元 */
  PointerEnter: 'pointerEnter',
  /** 指针离开图元 */
  PointerLeave: 'pointerLeave',
  /** 滚轮 */
  Wheel: 'wheel',
} as const;

/** 内置交互事件触发名联合 */
export type AnimationTriggerEvent = ValueOf<typeof AnimationTriggerEvent>;

/** 缓动预设名或三次贝塞尔曲线 */
export const EasingSchema = union([
  zodEnum(AnimationEasing),
  tuple([NormalizedFractionSchema, number(), NormalizedFractionSchema, number()]),
]).describe(
  'Easing curve: built-in easing name or cubic-bezier tuple [x1, y1, x2, y2]. Omitted fields use linear easing.',
);

/** 动画视口矩形四元组 */
const animationViewBoxSchema = tuple([number(), number(), PositiveNumberSchema, PositiveNumberSchema]);

/** 单个动画关键帧配置 */
export const KeyframeSchema = strictObject({
  at: NormalizedFractionSchema.describe(
    'Normalized keyframe time. Keyframes in one track must be sorted by this field.',
  ),
  value: union([number(), StrokeTokenRefSchema, CssColorSchema, animationViewBoxSchema]).describe(
    'Absolute property value at this keyframe. Value types are refined by the animation property.',
  ),
  easing: EasingSchema.optional().describe(
    'Easing from this keyframe to the next. Overrides track-level easing for that segment.',
  ),
});

/** 命名事件动画触发器 */
export const EventTriggerSchema = strictObject({
  onEvent: createOpenStringSchema(AnimationTriggerEvent).describe(
    'Runtime event name that starts playback (built-in interaction events or custom DOM/host event names). Only the event name enters the IR.',
  ),
});

/** 动画播放触发方式 */
export const TriggerSchema = union([zodEnum(AnimationTrigger), EventTriggerSchema]).describe(
  'Starts on load unless another trigger is specified.',
);

/** 变换动画支点位置 */
export const OriginSchema = union([
  zodEnum({ ...CenterAnchor, ...Anchor }).describe(
    'Named transform pivot using the canonical node anchor vocabulary, resolved against the animated element.',
  ),
  tuple([number(), number()]).describe('Explicit transform pivot in element-local coordinates [x, y].'),
]).describe(
  'Transform pivot for scale, scaleX, scaleY, and rotate. Non-transform properties ignore it; omitted fields use the element center.',
);

/** 动画轨道时序与触发配置 */
const animationTimingSchema = strictObject({
  duration: PositiveNumberSchema.describe('Duration of one animation iteration in milliseconds.'),
  delay: NonNegativeNumberSchema.optional().describe('Time before playback, in milliseconds.'),
  easing: EasingSchema.optional().describe(
    'Default easing for keyframe segments without keyframe-level easing. Omitted fields use linear easing.',
  ),
  iterations: union([PositiveNumberSchema, literal('infinite')])
    .optional()
    .describe('Defaults to one iteration.'),
  direction: zodEnum(AnimationDirection)
    .optional()
    .describe('Playback direction for each iteration. Omitted fields use normal.'),
  fill: zodEnum(AnimationFill)
    .optional()
    .describe(
      'Value mode outside the active interval. Omitted fields use forwards so static rendering matches the settled value.',
    ),
  trigger: TriggerSchema.optional().describe('Playback trigger. Omitted fields use load.'),
  origin: OriginSchema.optional().describe('Only affects scale and rotation; defaults to the element center.'),
});

/** 组合属性和值约束，保留属性与关键帧的类型关联 */
const createAnimationTrackSchema = <TProperty extends ZodType, TValue extends ZodType>(
  property: TProperty,
  value: TValue,
) =>
  strictObject({
    ...animationTimingSchema.shape,
    property: property.describe('Animation property that determines the keyframe value type and range.'),
    keyframes: array(KeyframeSchema.extend({ value }))
      .min(1)
      .refine(frames => frames.every((frame, index) => index === 0 || frame.at >= frames[index - 1].at), {
        message: 'keyframes must be sorted ascending by `at`',
      })
      .describe('Ordered keyframes with absolute values matching the animation property.'),
  });

/** 元素级声明式动画轨道配置（排除场景根级 `viewBox`） */
export const ElementAnimationTrackSchema = discriminatedUnion('property', [
  createAnimationTrackSchema(
    zodEnum([
      AnimationProperty.Opacity,
      AnimationProperty.FillOpacity,
      AnimationProperty.StrokeOpacity,
      AnimationProperty.PathDraw,
    ]),
    OpacitySchema,
  ),
  createAnimationTrackSchema(literal(AnimationProperty.StrokeWidth), StrokeWidthSchema),
  createAnimationTrackSchema(literal(AnimationProperty.DashOffset), StrokeDashOffsetSchema),
  createAnimationTrackSchema(zodEnum([AnimationProperty.Fill, AnimationProperty.Stroke]), CssColorSchema),
  createAnimationTrackSchema(zodEnum(AnimationTransformProperty), number()),
]).describe('Declarative element animation track with property-specific keyframe values and shared timing.');

/** 场景根级镜头动画轨道配置（仅允许 `viewBox`） */
export const SceneAnimationTrackSchema = createAnimationTrackSchema(
  literal(AnimationProperty.ViewBox),
  animationViewBoxSchema,
).describe('Declarative scene-root camera animation track animating the viewBox.');

/** 声明式动画轨道配置（元素级与场景根级轨道的联合） */
export const AnimationTrackSchema = discriminatedUnion('property', [
  ...ElementAnimationTrackSchema.options,
  SceneAnimationTrackSchema,
]).describe('Declarative animation track with property-specific keyframe values and shared timing.');

/** 元素级时间轴动画轨道（排除场景根级 `viewBox`） */
export type IRElementAnimationTrack = ZodInfer<typeof ElementAnimationTrackSchema>;

/** 场景根级镜头动画轨道（仅 `viewBox`） */
export type IRSceneAnimationTrack = ZodInfer<typeof SceneAnimationTrackSchema>;

/** 渲染无关、可 JSON 序列化的时间轴动画轨道；关键帧使用绝对属性值 */
export type IRAnimationTrack = ZodInfer<typeof AnimationTrackSchema>;

/** 单个动画关键帧 */
export type IRKeyframe = ZodInfer<typeof KeyframeSchema>;

/** 变换动画支点（命名锚点或元素局部坐标点）；用于缩放与旋转动画，省略时取元素几何中心 */
export type IRAnimationOrigin = ZodInfer<typeof OriginSchema>;
