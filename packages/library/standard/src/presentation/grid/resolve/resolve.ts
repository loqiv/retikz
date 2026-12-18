import { calculateGridBounds } from '../bounds';
import { GridLineDirectionSchema, GridSchema } from '../schema';
import type { IRGrid, IRGridLine } from '../schema';
import type { CanonicalGrid, CanonicalGridLine } from './types';

const DEFAULT_LINE = GridSchema.shape.line.parse(undefined);

const DEFAULT_MAJOR_OFFSET = GridLineDirectionSchema.shape.major.unwrap().shape.offset.parse(undefined);

const DEFAULT_BORDER = GridSchema.shape.border.unwrap().parse({});

const DEFAULT_LINE_OPTIONS = GridLineDirectionSchema.parse({});

/** 补齐单方向网格线的间距、边界补齐、主线偏移与对齐基准默认值；省略 `origin` 时默认对齐到当前方向下界 `min` */
const resolveGridLine = (source: IRGridLine, min: number): CanonicalGridLine => {
  const line: CanonicalGridLine = {
    ...source,
    spacing: source.spacing ?? DEFAULT_LINE_OPTIONS.spacing,
    includeBoundary: source.includeBoundary ?? DEFAULT_LINE_OPTIONS.includeBoundary,
    major:
      source.major === undefined
        ? undefined
        : {
            ...source.major,
            offset: source.major.offset ?? DEFAULT_MAJOR_OFFSET,
          },
    origin: source.origin ?? min,
  };
  return line;
};

/** 将网格原始输入规范化为完整编译配置，统一换算边界、展开竖直与水平线条配置并补齐外框默认值 */
export const resolveGrid = (source: IRGrid): CanonicalGrid => {
  const bounds = calculateGridBounds(source.bounds);
  const line = source.line ?? DEFAULT_LINE;
  const pair =
    typeof line === 'object' && 'vertical' in line
      ? line
      : {
          vertical: typeof line === 'object' ? line : {},
          horizontal: typeof line === 'object' ? line : {},
        };

  return {
    ...source,
    bounds,
    line:
      line === false
        ? false
        : {
            vertical: resolveGridLine(pair.vertical, bounds.minX),
            horizontal: resolveGridLine(pair.horizontal, bounds.minY),
          },
    border:
      source.border === undefined
        ? undefined
        : {
            ...source.border,
            padding: source.border.padding ?? DEFAULT_BORDER.padding,
            order: source.border.order ?? DEFAULT_BORDER.order,
            extendLines: source.border.extendLines ?? DEFAULT_BORDER.extendLines,
          },
  };
};
