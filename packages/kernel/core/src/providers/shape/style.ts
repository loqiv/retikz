import type { CompiledShapeStyle, EllipsePrimitive } from '../../contract';

type ShapePrimitiveStyle = Pick<
  EllipsePrimitive,
  | 'fill'
  | 'fillOpacity'
  | 'stroke'
  | 'strokeOpacity'
  | 'strokeWidth'
  | 'dashPattern'
  | 'dashOffset'
  | 'lineCap'
  | 'lineJoin'
  | 'opacity'
  | 'shadow'
  | 'blendMode'
>;

/** 将 shape style 落到基础形状 primitive 并补默认 fill / stroke / strokeWidth */
export const buildShapePrimitiveStyle = (style: CompiledShapeStyle): ShapePrimitiveStyle => {
  const { fill, stroke, strokeWidth, fillRule: _fillRule, ...passthroughStyle } = style;
  return {
    ...passthroughStyle,
    fill: fill ?? 'transparent',
    stroke: stroke ?? 'currentColor',
    strokeWidth: strokeWidth ?? 1,
  };
};
