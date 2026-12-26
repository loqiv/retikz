import {
  DrawableInstanceSchema,
  NodeLayoutSchema,
  NodeStyleSchema,
  PathStyleSchema,
  PathTransformSchema,
} from '@retikz/core';

const PAINT_STYLE_KEYS: ReadonlySet<string> = new Set(['color', 'fill', 'stroke']);

/** Core 可绘制实例共享宿主属性键集合（4 项：`animations`、`zIndex`、`paintOnly`、`pointerEvents`） */
export const DRAWABLE_HOST_PROPERTY_KEYS: ReadonlyArray<string> = Object.freeze(
  Object.keys(
    DrawableInstanceSchema.pick({
      animations: true,
      zIndex: true,
      paintOnly: true,
      pointerEvents: true,
    }).shape,
  ),
);

/** Core Node 顶层静态宿主属性键集合（8 项：Drawable + `cornerRadius`/`scale`/`boundary`/`rotate`） */
export const NODE_HOST_PROPERTY_KEYS: ReadonlyArray<string> = Object.freeze([
  'cornerRadius',
  'scale',
  'boundary',
  'rotate',
  ...DRAWABLE_HOST_PROPERTY_KEYS,
]);

/** Core Node 静态样式属性键集合（13 项：`NodeStyleSchema` 排除 `color`/`fill`/`stroke`） */
export const NODE_STATIC_STYLE_KEYS: ReadonlyArray<string> = Object.freeze(
  Object.keys(NodeStyleSchema.shape).filter(key => !PAINT_STYLE_KEYS.has(key)),
);

/** Core Node 静态布局属性键集合（9 项：完整 `NodeLayoutSchema`） */
export const NODE_STATIC_LAYOUT_KEYS: ReadonlyArray<string> = Object.freeze(Object.keys(NodeLayoutSchema.shape));

/** Core Ribbon 路径宿主属性键集合（6 项：`PathTransformSchema` + Drawable，不含顶层 `cornerRadius`） */
export const PATH_RIBBON_HOST_PROPERTY_KEYS: ReadonlyArray<string> = Object.freeze([
  ...Object.keys(PathTransformSchema.shape),
  ...DRAWABLE_HOST_PROPERTY_KEYS,
]);

/** Core Path 顶层宿主属性键集合（7 项：`cornerRadius` + Ribbon 宿主键） */
export const PATH_HOST_PROPERTY_KEYS: ReadonlyArray<string> = Object.freeze([
  'cornerRadius',
  ...PATH_RIBBON_HOST_PROPERTY_KEYS,
]);

/** Core Path 完整样式属性键集合（12 项：含 paint 键） */
export const PATH_STYLE_KEYS: ReadonlyArray<string> = Object.freeze(Object.keys(PathStyleSchema.shape));

/** Core Path 静态样式属性键集合（9 项：`PathStyleSchema` 排除 `color`/`fill`/`stroke`） */
export const PATH_STATIC_STYLE_KEYS: ReadonlyArray<string> = Object.freeze(
  PATH_STYLE_KEYS.filter(key => !PAINT_STYLE_KEYS.has(key)),
);
