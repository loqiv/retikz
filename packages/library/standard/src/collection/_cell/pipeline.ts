import type {
  CompositeChildHandle,
  CompositeCompileChild,
  CompositeCompileScopeProperties,
  CompositeDefinition,
  CompositeLayoutContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeOutputContext,
  IRChild,
  IRNode,
  IRScope,
  LayoutChildHandle,
  LayoutChildPlacement,
} from '@retikz/core';
import { intrinsicLayoutProposal, calculateLayoutAxisSize } from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';

import { RetikzStandardError, RetikzStandardErrorCode, roundedRectClip, roundedRectPath } from '../../_shared';
import type { CanonicalCell } from './resolve';

/** 集合单元格单次布局运行态，携带布局上下文、请求与子节点序号计数器 */
export type CellLayoutState = {
  /** 复合组件布局上下文 */
  context: CompositeLayoutContext;
  /** 当前复合布局请求 */
  request: CompositeLayoutRequest;
  /** 递增分配的子项句柄序号 */
  ordinal: number;
};

/** 单元格或索引内容经自然布局选定后的结果 */
export type SelectedCellContent = {
  selected: LayoutChildHandle;
  slotSize: Readonly<{ width: number; height: number }>;
  allocationBounds: Readonly<BoundsRect>;
};

/** 按自然尺寸提案为单元格或索引子项选定最终布局句柄与尺寸信息 */
export const selectContent = (context: CompositeLayoutContext, child: CompositeChildHandle): SelectedCellContent => {
  const probe = context.tryLayoutChild(child, intrinsicLayoutProposal('natural'));
  if (probe.kind === 'failed') return context.raise(probe.failure);
  const selected = probe.result;
  return { selected, slotSize: context.getSlotSize(selected), allocationBounds: context.getAllocationBounds(selected) };
};

/** 集合除单元格本体外附加输出的额外作用域或已定位子项 */
export type CellExtra = IRScope | LayoutChildPlacement;

/** 集合布局阶段传给输出阶段的单元格、附加项与外框装饰输入 */
export type CellLayoutOutput = {
  /** 包裹整个集合的作用域配置 */
  scope: CompositeCompileScopeProperties;
  /** 已排布的单元格放置列表 */
  cells: Array<CellPlacement>;
  /** 除单元格本体外的附加作用域或子项放置 */
  extra: Array<CellExtra>;
  /** 集合外框标签与样式装饰 */
  decoration: Pick<IRNode, 'label' | 'style'>;
};

/** 集合单元格管线的复合布局返回结果 */
export type CellLayoutResult = CompositeLayoutResult<CellLayoutOutput>;

/** 集合单元格管线的 `layout` 阶段回调类型 */
export type CellLayout<TStructure> = CompositeDefinition<never, TStructure, CellLayoutOutput>['layout'];

/** 单元格经过自然尺寸测量后的中间结果，记录规范化单元格、内容探测结果及含内边距的所需宽高 */
export type MeasuredCell = {
  /** 已完成样式与布局继承的规范化单元格 */
  cell: CanonicalCell;

  /** 格内绘图内容的自然布局探测结果；无内容时为 `undefined` */
  result?: SelectedCellContent;

  /** 单元格所需总宽度；显式指定数值宽度时直接采用，否则为内容宽度加上左右内边距 */
  width: number;

  /** 单元格所需总高度；显式指定数值高度时直接采用，否则为内容高度加上上下内边距 */
  height: number;
};

/** 单个单元格在集合局部坐标系中的最终放置位置、边框尺寸与角色标识 */
export type CellPlacement = {
  /** 该单元格对应的自然测量结果 */
  measured: MeasuredCell;
  /** 单元格左上角在集合局部坐标系中的横坐标 */
  x: number;
  /** 单元格左上角在集合局部坐标系中的纵坐标 */
  y: number;
  /** 分配给单元格边框区域的最终宽度 */
  width: number;
  /** 分配给单元格边框区域的最终高度 */
  height: number;
  /** 标识该单元格所属集合类型及键值角色的类别 */
  role: 'queue-cell' | 'stack-cell' | 'chain-cell' | 'array-cell' | 'matrix-cell' | 'map-key' | 'map-value';
};

/** 提取单元格文字与颜色样式作为作用域 `defaults` 配置，保证测量探测与最终回放阶段的继承样式一致 */
const cellContentDefaults = (
  style: Pick<CanonicalCell['style'], 'font' | 'textColor' | 'color'>,
): NonNullable<CompositeCompileScopeProperties['defaults']> => {
  const { font, textColor, color } = style;
  const effectiveTextColor = textColor ?? color;
  const textStyle = {
    ...(font === undefined ? {} : { font }),
    ...(effectiveTextColor === undefined ? {} : { textColor: effectiveTextColor }),
  };
  const labelTextStyle = {
    ...(font === undefined ? {} : { font }),
    ...(effectiveTextColor === undefined || effectiveTextColor === 'contrast' ? {} : { textColor: effectiveTextColor }),
  };
  return {
    ...(color === undefined ? {} : { style: { color } }),
    node: { style: textStyle, label: labelTextStyle },
    path: { label: labelTextStyle },
  };
};

/** 对单个规范化单元格内容执行自然尺寸探测，并结合显式尺寸与内边距计算所需宽高 */
export const measureCell = (
  cell: CanonicalCell,
  state: CellLayoutState,
  scope: CompositeCompileScopeProperties,
): MeasuredCell => {
  const position = state.ordinal++;
  const context = state.context.withScope(scope).withScope({ defaults: cellContentDefaults(cell.style) });
  const handle = () =>
    context.getOrCreateChild('cell:' + position, () =>
      cell.contentPath === undefined ? cell.content! : context.selectSourceChild(cell.contentPath),
    );
  const { padding, width, height } = cell.layout;
  const fixedWidth = typeof width === 'number';
  const fixedHeight = typeof height === 'number';
  if (state.request.kind === 'contribution') {
    if (cell.content === undefined || (fixedWidth && fixedHeight)) {
      return {
        cell,
        width: fixedWidth ? width : padding.left + padding.right,
        height: fixedHeight ? height : padding.top + padding.bottom,
      };
    }
    const axis = fixedWidth ? 'y' : fixedHeight ? 'x' : 'both';
    const probe = context.tryMeasureChild(handle(), intrinsicLayoutProposal('natural'), axis);
    if (probe.kind === 'failed') return context.raise(probe.failure);
    const measuredWidth = probe.result.axis === 'y' ? 0 : probe.result.width;
    const measuredHeight = probe.result.axis === 'x' ? 0 : probe.result.height;
    return {
      cell,
      width: fixedWidth ? width : measuredWidth + padding.left + padding.right,
      height: fixedHeight ? height : measuredHeight + padding.top + padding.bottom,
    };
  }
  const result = cell.content === undefined ? undefined : selectContent(context, handle());

  return {
    cell,
    result,
    width: fixedWidth ? width : (result?.slotSize.width ?? 0) + padding.left + padding.right,
    height: fixedHeight ? height : (result?.slotSize.height ?? 0) + padding.top + padding.bottom,
  };
};

/** 根据单元格边框区域生成透明无描边的矩形参考节点，用于按标识及别名暴露几何边界供连线引用 */
export const cellReferenceNode = (
  id: string,
  bounds: { x: number; y: number; width: number; height: number },
  aliasIds?: Array<string>,
): IRNode => ({
  type: 'node',
  id,
  ...(aliasIds === undefined ? {} : { aliasIds }),
  position: [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
  shape: 'rectangle',
  style: { fill: 'none', stroke: 'none', strokeWidth: 0 },
  layout: { minimumSize: { width: bounds.width, height: bounds.height }, padding: 0, margin: 0 },
});

/** 将已定位单元格编译为作用域子项，按背景填充、居中内容（按需圆角裁剪）与边框描边三层顺序输出 */
const emitCell = (
  placed: CellPlacement,
  context: Pick<CompositeOutputContext, 'createScope' | 'placeChild'>,
): CompositeCompileChild => {
  const {
    measured: { cell, result },
    x,
    y,
    width,
    height,
  } = placed;
  const { fill, cornerRadius, font, textColor, opacity, color, ...borderStyle } = cell.style;
  const border = { ...borderStyle, ...(opacity.stroke === undefined ? {} : { opacity: { stroke: opacity.stroke } }) };
  const radius = Math.min(cornerRadius, width / 2, height / 2);
  const { overflow } = cell.layout;

  return context.createScope(
    {
      transforms: [{ kind: 'translate', x, y }],
      defaults: {
        style: {
          ...(color === undefined ? {} : { color }),
          ...(opacity.overall === undefined ? {} : { opacity: opacity.overall }),
        },
      },
    },
    [
      roundedRectPath(width, height, radius, {
        zIndex: -1,
        style: { fill, stroke: 'none', opacity: { fill: opacity.fill } },
      }),
      ...(result === undefined
        ? []
        : [
            context.createScope(
              {
                zIndex: 0,
                defaults: cellContentDefaults({ font, textColor, color }),
                ...(overflow === 'clip' ? { clip: roundedRectClip(width, height, radius) } : {}),
              },
              [context.placeChild(result.selected)],
            ),
          ]),
      roundedRectPath(width, height, radius, { zIndex: 1, style: { ...border, fill: 'none' } }),
    ],
  );
};

/** 单元格布局所需的容器尺寸、作用域与附加内容配置 */
type InputCellsLayout = {
  /** 集合排布内容所需的自然宽度 */
  width: number;
  /** 集合排布内容所需的自然高度 */
  height: number;
  /** 包裹整个集合输出的作用域配置 */
  scope: CompositeCompileScopeProperties;
  /**
   * 除单元格之外一并输出的额外编译子项（如开口边框、索引标签、操作箭头）
   * @default []
   */
  extra?: Array<CellExtra>;
  /**
   * 集合整体的外部标签及其文本样式配置
   * @default {}
   */
  decoration?: Pick<IRNode, 'label' | 'style'>;
};

const placeContent = ({
  measured: { cell, result },
  x,
  y,
  width,
  height,
}: CellPlacement): Array<LayoutChildPlacement> => {
  if (!result) return [];
  const { padding } = cell.layout;
  const cx = Math.max(0, Math.min(width, (width + padding.left - padding.right) / 2));
  const cy = Math.max(0, Math.min(height, (height + padding.top - padding.bottom) / 2));
  return [
    {
      layout: result.selected,
      environment: {
        scopes: [{ transforms: [{ kind: 'translate', x, y }] }],
        transforms: [
          {
            kind: 'translate',
            x: cx - result.slotSize.width / 2 - result.allocationBounds.x,
            y: cy - result.slotSize.height / 2 - result.allocationBounds.y,
          },
        ],
      },
    },
  ];
};

/** 校验集合外框分配尺寸，按请求返回尺寸贡献或汇总单元格与附加项的布局结果 */
export const layoutCells = (
  cells: Array<CellPlacement>,
  options: InputCellsLayout,
  request: CompositeLayoutRequest,
): CellLayoutResult => {
  const { width, height, scope, extra = [], decoration = {} } = options;
  const axisSize = (axis: 'x' | 'y', natural: number) =>
    calculateLayoutAxisSize({
      axis,
      policy: { kind: 'content' },
      proposal: request.proposal[axis],
      minimumContribution: natural,
      naturalContribution: natural,
    }).allocationSize;
  const allocationBounds = { x: 0, y: 0, width: axisSize('x', width), height: axisSize('y', height) };
  if (width > allocationBounds.width + 1e-8 || height > allocationBounds.height + 1e-8)
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: 'Collection allocation cannot fit its cells and gaps.',
      details: { width, height, allocation: allocationBounds },
    });

  if (request.kind === 'contribution') {
    const { axis } = request;
    return {
      kind: 'contribution',
      contribution:
        axis === 'x'
          ? { axis: 'x', width: allocationBounds.width }
          : axis === 'y'
            ? { axis: 'y', height: allocationBounds.height }
            : { axis: 'both', width: allocationBounds.width, height: allocationBounds.height },
    };
  }

  const placements = cells.flatMap(placeContent);
  for (const item of extra) if ('layout' in item) placements.push(item);
  return { kind: 'layout', layout: { allocationBounds, placements, outputInput: { scope, cells, extra, decoration } } };
};

/** 按已排布的单元格与附加项输出集合的最终作用域、外框装饰与引用节点 */
export const composeCells: CompositeDefinition<never, unknown, CellLayoutOutput>['compose'] = (
  _,
  { allocationBounds, outputInput: { scope, cells, extra, decoration } },
  context,
) => {
  const children: Array<IRChild | CompositeCompileChild> = cells.map(cell => emitCell(cell, context));
  for (const item of extra) children.push('layout' in item ? context.placeChild(item.layout) : item);
  if (decoration.label !== undefined || scope.id !== undefined) {
    const { font, textColor, color, opacity } = decoration.style ?? {};
    children.push({
      type: 'scope',
      children: [
        {
          type: 'node',
          position: [allocationBounds.width / 2, allocationBounds.height / 2],
          shape: 'rectangle',
          boundary: 'shape',
          rotate: 0,
          scale: 1,
          cornerRadius: 0,
          style: {
            fill: 'none',
            stroke: 'none',
            strokeWidth: 0,
            shadow: 'none',
            blendMode: 'normal',
            ...(font === undefined ? {} : { font }),
            ...(textColor === undefined ? {} : { textColor }),
            ...(color === undefined ? {} : { color }),
            ...(opacity === undefined ? {} : { opacity }),
          },
          layout: {
            width: allocationBounds.width,
            minimumSize: { width: allocationBounds.width, height: allocationBounds.height },
            padding: 0,
            margin: 0,
          },
          ...(decoration.label === undefined ? {} : { label: decoration.label }),
        },
      ],
    });
  }

  for (const {
    measured: { cell },
    x,
    y,
    width: cellWidth,
    height: cellHeight,
  } of cells) {
    if (cell.id === undefined) continue;

    const bounds = { x, y, width: cellWidth, height: cellHeight };
    children.push({
      type: 'scope',
      defaults: { reset: ['node'] },
      children: [cellReferenceNode(cell.id, bounds, cell.aliasIds)],
    });
  }

  return { children: [context.createScope(scope, children)] };
};
