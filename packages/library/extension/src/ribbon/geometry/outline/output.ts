import type { IRPosition, PathCommand, PathPrimitive, CompiledPathAppearance } from '@retikz/core';

/** 将闭合带状轮廓命令与已编译外观合成为 `PathPrimitive`。填充默认依次回退 `color` 与 `'currentColor'`，描边字段仅在启用描边时附加 */
export const styledPrimitiveFromOutline = (
  outline: { commands: Array<PathCommand>; points: Array<IRPosition> },
  appearance: CompiledPathAppearance,
): PathPrimitive => {
  const strokeRequested = appearance.isStrokeEnabled;
  const primitive: PathPrimitive = {
    type: 'path',
    commands: outline.commands,
    fill: appearance.fill ?? appearance.color ?? 'currentColor',
    fillRule: appearance.fillRule,
    fillOpacity: appearance.fillOpacity,
    opacity: appearance.opacity,
    shadow: appearance.shadow,
    blendMode: appearance.blendMode,
  };
  if (strokeRequested) {
    primitive.stroke = appearance.stroke ?? 'currentColor';
    primitive.strokeWidth = appearance.strokeWidth;
    primitive.strokeOpacity = appearance.strokeOpacity;
    primitive.dashPattern = appearance.dashPattern;
    primitive.dashOffset = appearance.dashOffset;
    primitive.lineCap = appearance.lineCap;
    primitive.lineJoin = appearance.lineJoin;
  }

  return primitive;
};
