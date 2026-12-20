import type { IRNodeStyle } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';

/** 集合的节点和单元格按字段继承字体；图形字段与透明度通道由 Core 合并 */
export const mergeCollectionStyle = <TStyle extends Pick<IRNodeStyle, 'font' | 'opacity'>>(
  ...styles: Array<TStyle | undefined>
): ReturnType<typeof mergeGraphicStyle<TStyle>> => {
  const result = mergeGraphicStyle(...styles);
  if (result.font !== undefined) result.font = mergeDefinedProperties(styles.map(style => style?.font));
  return result;
};
