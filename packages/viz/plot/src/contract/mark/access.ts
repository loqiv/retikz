import type { IRGraphicStyle } from '@retikz/core';

import { RetikzPlotError } from '../../error';
import type { IRPlotChannel, IRPlotMark, IRPlotPathClosure, IRPlotPathMark } from '../../schemas';
import { isPlotChannel } from '../channel';

/** 读取作者在 `mark.properties` 中声明的原始固定属性值（不因同目标存在字段编码而屏蔽），仅供内部异常行回退与静态基线使用 */
export const authoredMarkProperty = <T>(mark: IRPlotMark, target: string): T | undefined =>
  (mark.properties as Record<string, unknown> | undefined)?.[target] as T | undefined;

/**
 * 读取图元指定视觉目标或自定义扩展通道的字段编码，其中透明度因子映射到 `opacity` 简写或其子成员
 * @param mark 待读取的图元声明
 * @param target 视觉目标或扩展通道名（如 `fill`、`opacity`、`opacity.fill`、`opacity.stroke` 或 `channels` 中的自定义键）
 * @returns 对应的字段编码；未声明时返回 `undefined`
 */
export const markChannelEncoding = (mark: IRPlotMark, target: string): IRPlotChannel | undefined => {
  const encodings = mark.encodings as
    | (Record<string, unknown> & {
        opacity?: IRPlotChannel | { overall?: IRPlotChannel; fill?: IRPlotChannel; stroke?: IRPlotChannel };
        channels?: Record<string, IRPlotChannel>;
      })
    | undefined;
  const opacity = encodings?.opacity;
  switch (target) {
    case 'opacity':
      return opacity === undefined ? undefined : isPlotChannel(opacity) ? opacity : opacity.overall;
    case 'opacity.fill':
      return opacity === undefined || isPlotChannel(opacity) ? undefined : opacity.fill;
    case 'opacity.stroke':
      return opacity === undefined || isPlotChannel(opacity) ? undefined : opacity.stroke;
    default: {
      const direct = encodings?.[target];
      if (isPlotChannel(direct)) return direct;
      return encodings?.channels?.[target];
    }
  }
};

/** 读取未被同目标字段编码覆盖的固定属性值；`opacity` 按 `overall`/`fill`/`stroke` 独立因子剔除，未编码的标量简写保留原样 */
export const markProperty = <T>(mark: IRPlotMark, target: string): T | undefined => {
  if (target === 'opacity') {
    const opacity = authoredMarkProperty<IRGraphicStyle['opacity']>(mark, 'opacity');
    if (opacity === undefined) return undefined;
    if (typeof opacity === 'number') {
      return (markChannelEncoding(mark, 'opacity') === undefined ? opacity : undefined) as T | undefined;
    }
    const overall = markChannelEncoding(mark, 'opacity') === undefined ? opacity.overall : undefined;
    const fill = markChannelEncoding(mark, 'opacity.fill') === undefined ? opacity.fill : undefined;
    const stroke = markChannelEncoding(mark, 'opacity.stroke') === undefined ? opacity.stroke : undefined;
    if (overall === undefined && fill === undefined && stroke === undefined) return undefined;
    return {
      ...(overall === undefined ? {} : { overall }),
      ...(fill === undefined ? {} : { fill }),
      ...(stroke === undefined ? {} : { stroke }),
    } as T;
  }
  if (markChannelEncoding(mark, target) !== undefined) return undefined;
  return authoredMarkProperty<T>(mark, target);
};

/** 返回剔除了已被字段编码（含 `encodings.channels`）覆盖的固定外观属性副本；透明度按 `overall`/`fill`/`stroke` 独立因子剔除 */
export const unencodedMarkProperties = <T extends IRPlotMark>(mark: T): T['properties'] => {
  if (mark.properties === undefined) return undefined;
  const properties: Record<string, unknown> = { ...mark.properties };
  const encodings = mark.encodings as
    | (Record<string, unknown> & { channels?: Record<string, IRPlotChannel> })
    | undefined;
  for (const [target, binding] of Object.entries(encodings ?? {})) {
    if (target === 'label' || target === 'opacity' || target === 'channels') continue;
    if (isPlotChannel(binding)) delete properties[target];
  }
  for (const [target, binding] of Object.entries(encodings?.channels ?? {})) {
    if (isPlotChannel(binding)) delete properties[target];
  }
  if (properties.opacity !== undefined) {
    const opacity = markProperty<IRGraphicStyle['opacity']>(mark, 'opacity');
    if (opacity === undefined) delete properties.opacity;
    else properties.opacity = opacity;
  }
  return properties;
};

/** 解析后的路径闭合策略：静态闭合（`cycle` / `baseline`）或数据驱动的逐行堆叠基线 */
export type ResolvedPathClosure = IRPlotPathClosure | { kind: 'stack'; baselineField: string };

/** 解析路径图元的闭合策略，并在静态与编码闭合冲突时抛出错误 */
export const resolvePathClosure = (mark: IRPlotPathMark): ResolvedPathClosure | undefined => {
  const staticClosure = mark.properties?.closure;
  const baselineField = mark.encodings.closure?.baseline;
  if (staticClosure !== undefined && baselineField !== undefined) {
    throw new RetikzPlotError('plot: static properties.closure cannot be combined with encodings.closure.baseline');
  }
  if (baselineField !== undefined) return { kind: 'stack', baselineField };
  return staticClosure;
};
