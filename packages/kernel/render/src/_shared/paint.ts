import { parseStaticCssColor } from '@retikz/foundation';

/** shadow color 缺省（半透明黑）；compile 通常已补，渲染端再兜一层 */
export const DEFAULT_SHADOW_COLOR = 'rgba(0,0,0,0.5)';

/** 渲染时 rgb 与 rgba 可互作别名；按分隔方式和分量数选择静态解析器的函数名 */
export const parsePaintColor = (color: string) => {
  const value = color.trim();
  if (!/^rgba?\(/i.test(value)) return parseStaticCssColor(value);

  const body = value.slice(value.indexOf('('));
  const name = body.includes(',') && body.split(',', 4).length === 4 ? 'rgba' : 'rgb';
  return parseStaticCssColor(name + body);
};

/** 单位方框（objectBoundingBox，0..1）内的渐变线端点 */
type GradientLine = {
  /** 渐变起点在单位包围盒中的横坐标 */
  x1: number;
  /** 渐变起点在单位包围盒中的纵坐标 */
  y1: number;
  /** 渐变终点在单位包围盒中的横坐标 */
  x2: number;
  /** 渐变终点在单位包围盒中的纵坐标 */
  y2: number;
};

/** 按屏幕坐标系方向角（度，默认 0° 指向 +x、90° 指向 +y）计算单位包围盒内经过 `(0.5, 0.5)` 的渐变起止端点 */
export const gradientLineFromAngle = (angle: number | undefined): GradientLine => {
  const rad = ((angle ?? 0) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);

  return { x1: 0.5 - dx * 0.5, y1: 0.5 - dy * 0.5, x2: 0.5 + dx * 0.5, y2: 0.5 + dy * 0.5 };
};
