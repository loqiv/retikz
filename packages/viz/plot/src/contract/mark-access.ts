import type { IRPlotChannel, IRPlotMark } from '../schemas';
import { authoredMarkProperty } from '../shared';

const isChannelBinding = (value: unknown): value is IRPlotChannel =>
  typeof value === 'string' || (value !== null && typeof value === 'object' && 'field' in value);

/**
 * 读取图元指定视觉目标的字段编码，其中透明度因子映射到 `opacity` 简写或其子成员
 * @param mark 待读取的图元声明
 * @param target 视觉目标通道名（如 `fill`、`opacity`、`fillOpacity`、`strokeOpacity`）
 * @returns 对应的字段编码；未声明时返回 `undefined`
 */
export const markChannelEncoding = (mark: IRPlotMark, target: string): IRPlotChannel | undefined => {
  const encodings = mark.encodings as
    | (Record<string, IRPlotChannel | undefined> & {
        opacity?: IRPlotChannel | { overall?: IRPlotChannel; fill?: IRPlotChannel; stroke?: IRPlotChannel };
      })
    | undefined;
  const opacity = encodings?.opacity;
  switch (target) {
    case 'opacity':
      return opacity === undefined ? undefined : isChannelBinding(opacity) ? opacity : opacity.overall;
    case 'fillOpacity':
      return opacity === undefined || isChannelBinding(opacity) ? undefined : opacity.fill;
    case 'strokeOpacity':
      return opacity === undefined || isChannelBinding(opacity) ? undefined : opacity.stroke;
    default:
      return encodings?.[target];
  }
};

/**
 * 读取未被同目标字段编码覆盖的固定属性值
 * @template T 期望返回的属性值类型
 * @param mark 待读取的图元声明
 * @param target 视觉目标属性名
 * @returns 有效的固定属性值；若已被同目标编码覆盖或未配置则返回 `undefined`
 */
export const markProperty = <T>(mark: IRPlotMark, target: string): T | undefined => {
  if (markChannelEncoding(mark, target) !== undefined) return undefined;
  return authoredMarkProperty<T>(mark, target);
};

/**
 * 返回剔除了已被字段编码覆盖的固定外观属性副本
 * @description `anchorId` 与 `label` 等结构目标保持原样；透明度按 `overall`、`fill`、`stroke` 独立因子剔除
 * @template T 具体图元类型
 * @param mark 待处理的图元声明
 * @returns 过滤后的图元属性对象；原图元未声明 `properties` 时返回 `undefined`
 */
export const unencodedMarkProperties = <T extends IRPlotMark>(mark: T): T['properties'] => {
  if (mark.properties === undefined) return undefined;
  const properties: Record<string, unknown> = { ...mark.properties };
  for (const [target, binding] of Object.entries(mark.encodings ?? {})) {
    if (target === 'anchorId' || target === 'label' || target === 'opacity') continue;
    if (isChannelBinding(binding)) delete properties[target];
  }
  if (properties.opacity !== undefined) {
    const opacity = Object.fromEntries(
      (['overall', 'fill', 'stroke'] as const).flatMap((factor, index) => {
        const value = markProperty<number>(mark, ['opacity', 'fillOpacity', 'strokeOpacity'][index]);
        return value === undefined ? [] : [[factor, value]];
      }),
    );
    if (Object.keys(opacity).length === 0) delete properties.opacity;
    else properties.opacity = opacity;
  }
  return properties;
};
