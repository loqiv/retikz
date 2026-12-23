import { RetikzPlotError } from '../error';
import type { IRPlotChannel, IRPlotMark, IRPlotPathClosure, IRPlotPathMark } from '../schemas';
import { PathMarkKind } from '../schemas';
import { isChannelBinding } from './channel';

/** 读取作者在 `mark.properties` 中声明的原始固定属性值（不因同目标存在字段编码而屏蔽），仅供内部异常行回退使用 */
export const authoredMarkProperty = <T>(mark: IRPlotMark, target: string): T | undefined => {
  const properties: Record<string, unknown> | undefined = mark.properties;
  const opacity = properties?.opacity as number | { overall?: number; fill?: number; stroke?: number } | undefined;
  switch (target) {
    case 'opacity':
      return (typeof opacity === 'number' ? opacity : opacity?.overall) as T | undefined;
    case 'fillOpacity':
      return (typeof opacity === 'number' ? undefined : opacity?.fill) as T | undefined;
    case 'strokeOpacity':
      return (typeof opacity === 'number' ? undefined : opacity?.stroke) as T | undefined;
    default:
      return properties?.[target] as T | undefined;
  }
};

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

/** 读取未被同目标字段编码覆盖的固定属性值 */
export const markProperty = <T>(mark: IRPlotMark, target: string): T | undefined => {
  if (markChannelEncoding(mark, target) !== undefined) return undefined;
  return authoredMarkProperty<T>(mark, target);
};

/** 返回剔除了已被字段编码覆盖的固定外观属性副本；透明度按 `overall`/`fill`/`stroke` 独立因子剔除 */
export const unencodedMarkProperties = <T extends IRPlotMark>(mark: T): T['properties'] => {
  if (mark.properties === undefined) return undefined;
  const properties: Record<string, unknown> = { ...mark.properties };
  for (const [target, binding] of Object.entries(mark.encodings ?? {})) {
    if (target === 'label' || target === 'opacity') continue;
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

/** 描边路径主形态的固定属性（已排除丝带路径分支） */
export type StrokePathProperties = Exclude<
  NonNullable<IRPlotPathMark['properties']>,
  { kind: typeof PathMarkKind.Ribbon }
>;

/** 读取描边路径主形态的固定属性；丝带路径或未配置属性时返回 `undefined` */
export const strokePathPropertiesOf = (mark: IRPlotPathMark): StrokePathProperties | undefined =>
  mark.properties?.kind === PathMarkKind.Ribbon ? undefined : mark.properties;

/** 解析后的路径闭合策略：静态闭合（`cycle` / `baseline`）或数据驱动的逐行堆叠基线 */
export type ResolvedPathClosure = IRPlotPathClosure | { kind: 'stack'; baselineField: string };

/** 解析路径图元的闭合策略，并在丝带路径混用或静态与编码闭合冲突时抛出错误 */
export const resolvePathClosure = (mark: IRPlotPathMark): ResolvedPathClosure | undefined => {
  const baselineField = mark.encodings.closure?.baseline;
  if (mark.properties?.kind === PathMarkKind.Ribbon) {
    if (baselineField !== undefined) {
      throw new RetikzPlotError('plot: ribbon cannot use encodings.closure');
    }
    return undefined;
  }
  const staticClosure = mark.properties?.closure;
  if (staticClosure !== undefined && baselineField !== undefined) {
    throw new RetikzPlotError('plot: static properties.closure cannot be combined with encodings.closure.baseline');
  }
  if (baselineField !== undefined) return { kind: 'stack', baselineField };
  return staticClosure;
};
