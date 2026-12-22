import type { IRPlotMark } from '../schemas';

/**
 * 读取作者在 `mark.properties` 中声明的原始固定属性值（不因同目标存在字段编码而屏蔽），仅供内部异常行回退使用
 * @template T 期望返回的属性值类型
 * @param mark 待读取的图元声明
 * @param target 视觉目标属性名（透明度子因子映射到 `opacity.overall/fill/stroke`）
 * @returns 声明的固定属性值；未配置时返回 `undefined`
 */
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
      return properties?.[target === 'align' ? 'textAlign' : target] as T | undefined;
  }
};
