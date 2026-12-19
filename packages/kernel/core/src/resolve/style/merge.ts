import { mergeDefinedProperties } from '@retikz/foundation';

import type { IRFont, IRGraphicStyle } from '../../schemas';
import type { GraphicOpacityResolution } from './types';

/** 将数值不透明度展开为 overall 字段，供逐字段合并 */
const opacityFactors = (value: IRGraphicStyle['opacity']) => (typeof value === 'number' ? { overall: value } : value);

/** 按参数顺序合并字体，后面的非 undefined 字段优先；全部省略时返回 undefined */
export const mergeFont = (...fonts: Array<IRFont | undefined>): IRFont | undefined =>
  fonts.every(font => font === undefined) ? undefined : mergeDefinedProperties(fonts);

type NormalizedGraphicOpacity = Exclude<IRGraphicStyle['opacity'], number | undefined>;

type MergedGraphicStyle<T extends Pick<IRGraphicStyle, 'opacity'>> = string extends keyof T
  ? {
      [K in keyof T]?: K extends 'opacity' ? NormalizedGraphicOpacity : T[K] | NormalizedGraphicOpacity;
    } & {
      opacity?: NormalizedGraphicOpacity;
    }
  : Omit<Partial<T>, 'opacity'> & { opacity?: NormalizedGraphicOpacity };

/**
 * 按参数顺序合并图形样式，靠后的非 `undefined` 字段优先
 * @description `opacity` 的 `overall`、`fill`、`stroke` 分别独立继承；数值简写会被归一化为 `{ overall }` 对象
 * @template T 参与合并的图形样式类型，结果保留除 `opacity` 外的可选字段，并将 `opacity` 收窄为分通道对象
 * @param styles 按优先级从低到高排列的样式对象
 * @returns 合并后的图形样式对象
 */
export const mergeGraphicStyle = <T extends Pick<IRGraphicStyle, 'opacity'>>(
  ...styles: Array<T | undefined>
): MergedGraphicStyle<T> => {
  const merged = mergeDefinedProperties<T>(styles);
  const factors = mergeDefinedProperties(styles.map(style => opacityFactors(style?.opacity)));
  if (Object.keys(factors).length > 0) merged.opacity = factors;
  return merged as MergedGraphicStyle<T>;
};

/**
 * 将图形不透明度配置拆分为整体、填充与描边三个独立字段
 * @param value 数值简写或分通道不透明度对象
 * @returns 拆分后的不透明度字段对象，未声明的通道保持省略
 */
export const resolveGraphicOpacity = (value: IRGraphicStyle['opacity']): GraphicOpacityResolution => {
  const factors = opacityFactors(value);
  return {
    ...(factors?.overall === undefined ? {} : { opacity: factors.overall }),
    ...(factors?.fill === undefined ? {} : { fillOpacity: factors.fill }),
    ...(factors?.stroke === undefined ? {} : { strokeOpacity: factors.stroke }),
  };
};

/** 将片段自身不透明度与宿主不透明度相乘，任一省略时直接返回另一个 */
export const combineOpacity = (segment?: number, host?: number): number | undefined =>
  segment !== undefined ? (host !== undefined ? segment * host : segment) : host;
