import type {
  IRArrowDetail,
  IRMarkStyle,
  IRPathArrow,
  IRPathArrowEnd,
  IRPathMark,
  IRPathMarkDefault,
} from '../../schemas';
import { mergeGraphicStyle } from './merge';
import type { MergedStyleDefaults } from './types';

/** 合并单侧箭头样式：下层只覆盖已声明字段，其余继承上层默认值 */
const mergeArrowEnd = (
  parent: IRPathArrowEnd | undefined,
  own: IRPathArrowEnd | undefined,
): IRPathArrowEnd | undefined =>
  parent === undefined && own === undefined ? undefined : mergeGraphicStyle(parent, own);

/** 合并单个端点箭头的共用默认、单端默认与自身样式（保留自身与默认 `color`，由解析期在缺省时回退路径主色） */
const mergeEndpointArrowAppearance = (
  mark: IRMarkStyle,
  endpoint: 'start' | 'end',
  scopeDefaults: MergedStyleDefaults,
): IRMarkStyle => {
  const detail = scopeDefaults.path?.arrow;
  if (detail === undefined) return mark;

  const { start, end, ...top } = detail;
  const side = endpoint === 'start' ? start : end;

  return mergeGraphicStyle(top, side, mark);
};

/** 合并路径箭头默认值：own 中非 undefined 的字段覆盖 parent，start / end 各自逐字段合并 */
export const mergeArrowDefaults = (parent: IRArrowDetail, own: IRArrowDetail): IRArrowDetail => {
  const { start: parentStart, end: parentEnd, ...parentStyle } = parent;
  const { start: ownStart, end: ownEnd, ...ownStyle } = own;
  const out: IRArrowDetail = mergeGraphicStyle(parentStyle, ownStyle);
  const start = mergeArrowEnd(parentStart, ownStart);
  if (start !== undefined) out.start = start;
  const end = mergeArrowEnd(parentEnd, ownEnd);
  if (end !== undefined) out.end = end;

  return out;
};

/**
 * 合并沿线标记默认值：`own` 中非 `undefined` 的字段覆盖 `parent`，`opacity` 分通道独立合并
 * @param parent 上层沿线标记默认配置
 * @param own 当前层沿线标记默认覆盖
 * @returns 合并后的沿线标记默认配置
 */
export const mergeMarkDefaults = (parent: IRPathMarkDefault, own: IRPathMarkDefault): IRPathMarkDefault =>
  mergeGraphicStyle(parent, own);

/** 为已有沿线标记补齐 `path.mark` 默认样式与放置属性，不借用 `path.arrow`，不创建缺失标记 */
export const mergePathMarks = (
  marks: Array<IRPathMark> | undefined,
  scopeDefaults: MergedStyleDefaults,
): Array<IRPathMark> | undefined => {
  if (marks === undefined) return undefined;
  const markDefault = scopeDefaults.path?.mark;
  if (markDefault === undefined) return marks;

  const {
    positionMode: defaultPositionMode,
    positionGeometry: defaultPositionGeometry,
    rotate: defaultRotate,
    ...defaultStyle
  } = markDefault;

  return marks.map(item => {
    const { position, positionMode, positionGeometry, rotate, ...itemStyle } = item;
    const effectivePositionMode = positionMode ?? defaultPositionMode;
    const effectivePositionGeometry = positionGeometry ?? defaultPositionGeometry;
    const effectiveRotate = rotate ?? defaultRotate;

    return {
      ...mergeGraphicStyle(defaultStyle, itemStyle),
      position,
      ...(effectivePositionMode === undefined ? {} : { positionMode: effectivePositionMode }),
      ...(effectivePositionGeometry === undefined ? {} : { positionGeometry: effectivePositionGeometry }),
      ...(effectiveRotate === undefined ? {} : { rotate: effectiveRotate }),
    };
  });
};

/** 为显式存在的端点箭头应用 `path.arrow` 默认配置，不创建缺省端点 */
export const mergePathArrows = (
  arrow: IRPathArrow | undefined,
  scopeDefaults: MergedStyleDefaults,
): IRPathArrow | undefined => {
  if (arrow === undefined) return undefined;
  const result: IRPathArrow = {};
  for (const endpoint of ['start', 'end'] as const) {
    const source = arrow[endpoint];
    if (source === undefined) continue;
    const style = mergeEndpointArrowAppearance(source, endpoint, scopeDefaults);
    result[endpoint] = {
      ...style,
      endpointOverlap: source.endpointOverlap ?? scopeDefaults.path?.arrow?.[endpoint]?.endpointOverlap,
    };
  }
  return result;
};
