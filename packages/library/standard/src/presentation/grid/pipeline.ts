import type { IRPath, IRScope } from '@retikz/core';

import { enumerateLattice } from '../_shared/lattice';
import type { IRStandardPathBorderStyle, IRStandardPathStrokeStyle } from '../_shared/path-style';
import type { GridNumericBounds } from './bounds';
import type { CanonicalGridLine } from './resolve';
import type { CanonicalGrid } from './resolve';
import { resolveGrid } from './resolve';
import { GridBorderOrder } from './schema';
import type { IRGrid } from './schema';

type GridBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

type GridLineBounds = GridBounds & {
  lineMinX: number;
  lineMaxX: number;
  lineMinY: number;
  lineMaxY: number;
};

type GridLineConfig = CanonicalGridLine;

/** 使用非负取模判断格点序号是否命中主网格线周期；无序号的补入边界线返回 `false` */
const isMajorLine = (index: number | undefined, major: GridLineConfig['major']): boolean => {
  if (major === undefined || index === undefined) return false;
  return (((index - major.offset) % major.every) + major.every) % major.every === 0;
};

/** 创建单条网格线的核心直线路径，并拆分 `zIndex` 与描边样式 */
const createGridLinePath = (
  from: [number, number],
  to: [number, number],
  style: IRStandardPathStrokeStyle | undefined,
): IRPath => {
  const { zIndex, ...appearance } = style ?? {};
  return {
    ...(zIndex === undefined ? {} : { zIndex }),
    ...(style === undefined ? {} : { style: appearance }),
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: from },
      { type: 'step', kind: 'line', to },
    ],
  };
};

/** 枚举指定方向网格线并按普通/主线样式（主线浅覆盖普通线）追加路径；格点越界或超限时抛出 `SchemaInvariant` 错误 */
const appendGridLines = (
  paths: Array<IRPath>,
  axis: 'vertical' | 'horizontal',
  canonical: GridNumericBounds,
  bounds: GridLineBounds,
  line: GridLineConfig,
): void => {
  const isVertical = axis === 'vertical';
  const lattice = enumerateLattice({
    min: isVertical ? canonical.minX : canonical.minY,
    max: isVertical ? canonical.maxX : canonical.maxY,
    spacing: line.spacing,
    origin: line.origin,
    includeBoundary: line.includeBoundary,
  });

  lattice.forEach(item => {
    const from: [number, number] = isVertical ? [item.value, bounds.lineMinY] : [bounds.lineMinX, item.value];
    const to: [number, number] = isVertical ? [item.value, bounds.lineMaxY] : [bounds.lineMaxX, item.value];
    const resolvedStyle = isMajorLine(item.index, line.major) ? { ...line.style, ...line.major?.style } : line.style;
    paths.push(createGridLinePath(from, to, resolvedStyle));
  });
};

/** 创建向外扩展指定 `padding` 的闭合矩形外框路径 */
const createGridBorderPath = (
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  padding: number,
  style: IRStandardPathBorderStyle | undefined,
): IRPath => {
  const { zIndex, ...appearance } = style ?? {};
  return {
    ...(zIndex === undefined ? {} : { zIndex }),
    ...(style === undefined ? {} : { style: appearance }),
    type: 'path',
    children: [
      {
        type: 'step',
        kind: 'rectangle',
        from: [minX - padding, minY - padding],
        to: [maxX + padding, maxY + padding],
      },
    ],
  };
};

/**
 * 将规则笛卡尔网格复合图元编译为核心路径或带定位平移的子作用域
 * @description 按外框顺序（前置或后置）依次生成外框、竖直网格线与水平网格线；
 * 若边界采用中心点加宽高写法，则额外包一层带 `offset-translate` 变换的内部 `Scope` 交由核心编译阶段解析位置
 * @param grid 持久化的网格复合图元输入
 * @returns 包含网格线与可选外框的核心 `Scope`
 * @throws {RetikzStandardError} 任意方向的格点枚举越界或超过单轴数量上限时抛出 `SchemaInvariant` 错误
 */
export const lowerGrid = (grid: IRGrid): IRScope => buildGridScope(resolveGrid(grid));

/** 将规范化后的网格配置展开为包含外框与网格线路径的核心 `Scope` */
export const buildGridScope = (grid: CanonicalGrid): IRScope => {
  const { namespace: _namespace, type: _type, bounds, line, border, ...scopeProps } = grid;
  void _namespace;
  void _type;
  const canonical = bounds;
  const { minX, minY, maxX, maxY, position } = canonical;
  const canonicalLines = line;
  const borderPadding = border?.padding ?? 0;
  const lineBounds: GridLineBounds = {
    minX,
    maxX,
    minY,
    maxY,
    lineMinX: border?.extendLines ? minX - borderPadding : minX,
    lineMaxX: border?.extendLines ? maxX + borderPadding : maxX,
    lineMinY: border?.extendLines ? minY - borderPadding : minY,
    lineMaxY: border?.extendLines ? maxY + borderPadding : maxY,
  };
  const paths: Array<IRPath> = [];

  if (border?.order === GridBorderOrder.Behind) {
    paths.push(createGridBorderPath(minX, minY, maxX, maxY, borderPadding, border.style));
  }

  if (canonicalLines !== false) {
    appendGridLines(paths, 'vertical', canonical, lineBounds, canonicalLines.vertical);
    appendGridLines(paths, 'horizontal', canonical, lineBounds, canonicalLines.horizontal);
  }

  if (border !== undefined && border.order === GridBorderOrder.Front) {
    paths.push(createGridBorderPath(minX, minY, maxX, maxY, borderPadding, border.style));
  }

  const children: Array<IRPath | IRScope> =
    position === undefined
      ? paths
      : [
          {
            type: 'scope',
            transforms: [{ kind: 'offset-translate', of: position }],
            children: paths,
          },
        ];

  return { type: 'scope', ...scopeProps, children };
};
