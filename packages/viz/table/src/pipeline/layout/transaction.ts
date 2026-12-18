import type {
  CompositeCompileChild,
  CompositeLayoutContext,
  IRChild,
  LayoutAxisProposal,
  LayoutChildProbe,
  LayoutChildHandle,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeLayout,
  CompositeOutputContext,
  CompositeOutput,
} from '@retikz/core';
import {
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
  naturalLayoutProposal,
  safeThrownDetail,
} from '@retikz/core';
import type { Datasets } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { mergeBoundsRects } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import type { PreparedTableData, PresentedTableModel, SemanticTableCell } from '../../contract';
import { RetikzTableError, RetikzTableErrorCode } from '../../error';
import { mergeTableDefaults, resolveTableThemeDefaults } from '../../providers/style';
import type { IRTable, IRTableBorder, IRTableCellBorders, IRTableDefaults, IRTableLayout } from '../../schemas';
import { TableBorderKind, TableBorderMode, TableCellLocation, TableCellPayloadKind, TableRowKind } from '../../schemas';
import type { DeepReadonly } from '../../shared';
import { formatTable } from '../formatter';
import { emitTableBorderScope, emitTableBoundsSentinel, emitTableCellBackground } from '../lower';
import { buildTableLayoutManifest } from '../manifest';
import type { TableLayoutManifestOutput } from '../manifest';
import { prepareTableDataSync } from '../preparation';
import { presentTable } from '../presentation';
import type {
  TableCellAppearanceTrace,
  TableDefaultsLayer,
  TableDefaultsResolution,
  TablePlanResolution,
} from '../rule';
import { presentationInputsOfTableCellPlans, resolveTableCellPlans } from '../rule';
import { resolveTableStructure } from '../structure';
import type { TablesLoweringOptions } from '../types';
import type { TableBorderCandidateResolution, TableBorderGraph, TableBorderSide } from './border';
import { buildTableBorderGraph } from './border';
import { calculateTableCellBox, calculateTableCellContentBox, calculateTableCellOuterSize } from './cell';
import type { TableCellContentPlacement } from './content';
import { placeTableCellContent } from './content';
import { resolveTableLayout } from './resolve';
import { calculateTableSpanContributions } from './span-computation';
import { calculateTableTracks } from './track-computation';
import { applyTableTrackOverrides } from './track-resolution';
import type {
  CanonicalTableTrackSize,
  CompiledTableCellLayout,
  CompiledTableLayout,
  CompiledTableTrackLayout,
  TableTrackContribution,
} from './types';

/** 表格布局事务传递给输出阶段的轨道、单元格探测、背景与边框数据 */
export type TableLayoutOutput = Readonly<{
  /** 已完成呈现阶段的表格事务输入 */
  input: InputPresentedTableTransaction;
  /** 求解后的各行轨道布局几何 */
  rows: ReadonlyArray<CompiledTableTrackLayout>;
  /** 求解后的各列轨道布局几何 */
  columns: ReadonlyArray<CompiledTableTrackLayout>;
  /** 各单元格的语义模型与最终布局句柄 */
  probes: Array<TableCellProbe>;
  /** 各单元格的外框与内容区域矩形 */
  boxes: Array<{ box: BoundsRect; contentBox: BoundsRect }>;
  /** 各单元格可选背景图元列表 */
  backgrounds: Array<IRChild | undefined>;
  /** 求解后的表格边框图 */
  graph: TableBorderGraph;
  /** 可选边框作用域的最终布局句柄 */
  borderResult?: LayoutChildHandle;
}>;

type TableTransactionCompilation = CompositeLayoutResult<TableLayoutOutput>;

const contributionOf = (
  request: CompositeLayoutRequest,
  width: number,
  height: number,
): TableTransactionCompilation => {
  if (request.kind !== 'contribution') throw Error('Expected table contribution request');
  const { axis } = request;
  return {
    kind: 'contribution',
    contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
  };
};

/** 已完成呈现阶段的表格布局事务输入 */
type InputPresentedTableTransaction = Readonly<{
  /** 可选的表格根标识 */
  tableId?: string;
  /** 透传到表格根 Scope 的 JSON 元数据 */
  meta?: JsonObject;
  /** 表格轨道、间距与默认边框配置 */
  layout?: IRTableLayout;
  /** 与规范语义模型严格对齐的呈现结果 */
  presented: PresentedTableModel;
  /** 同次编译生效的 Core 主题上下文 */
  theme: CompositeLayoutContext['theme'];
  /** 当前表格布局与呈现共同采用的已解析默认值 */
  defaultTable: TableDefaultsResolution;
  /** 同次编译产出的单元格计划、图例描述与视觉编码摘要 */
  plan: TablePlanResolution;
}>;

type TableCellProbe = Readonly<{
  semantic: SemanticTableCell;
  final: LayoutChildHandle;
}>;

type TableTransactionStage = 'intrinsic Cell layout' | 'constrained Cell layout' | 'Border Scope layout';

/** 表格布局事务中用于精确定位单元格的地址 */
type TableTransactionCellLocator = Readonly<{
  /** 作者显式指定的可选单元格标识 */
  id?: string;
  /** 规范行下标 */
  rowIndex: number;
  /** 规范列下标 */
  columnIndex: number;
}>;

/** 创建携带表格阶段与单元格定位详情的事务错误 */
const tableTransactionStageError = (
  stage: TableTransactionStage,
  cause: unknown,
  tableId?: string,
  cellLocator?: TableTransactionCellLocator,
): RetikzTableError => {
  const table = tableId === undefined ? 'table' : `table "${tableId}"`;
  const cell =
    cellLocator === undefined
      ? ''
      : cellLocator.id === undefined
        ? `: Cell ${cellLocator.rowIndex}:${cellLocator.columnIndex}`
        : `: Cell "${cellLocator.id}" at ${cellLocator.rowIndex}:${cellLocator.columnIndex}`;
  const message = safeThrownDetail(cause);

  return new RetikzTableError({
    code: RetikzTableErrorCode.TransactionStageFailed,
    message: `${table}: ${stage}${cell}: ${message}`,
    details: {
      stage,
      ...(tableId === undefined ? {} : { tableId }),
      ...(cellLocator === undefined
        ? {}
        : {
            rowIndex: cellLocator.rowIndex,
            columnIndex: cellLocator.columnIndex,
            ...(cellLocator.id === undefined ? {} : { cellId: cellLocator.id }),
          }),
    },
    cause,
  });
};

/** 为选中失败路径的错误对象补充表格阶段上下文，并保留原有 Error 实例 */
const runTableTransactionStage = <TResult>(
  stage: TableTransactionStage,
  tableId: string | undefined,
  cellLocator: TableTransactionCellLocator | undefined,
  run: () => TResult,
): TResult => {
  try {
    return run();
  } catch (error) {
    const contextual = tableTransactionStageError(stage, error, tableId, cellLocator);
    if (error instanceof Error) {
      error.message = contextual.message;
      throw error;
    }

    throw contextual;
  }
};

/** 提取探测结果；若遇到可恢复失败则补充表格阶段上下文后重新抛出 */
const requireTableProbeResult = (
  context: CompositeLayoutContext,
  probe: LayoutChildProbe<LayoutChildHandle>,
  stage: TableTransactionStage,
  tableId: string | undefined,
  cellLocator: TableTransactionCellLocator | undefined,
): LayoutChildHandle => {
  if (probe.kind === LayoutChildProbeKind.Resolved) return probe.result;
  return runTableTransactionStage(stage, tableId, cellLocator, () => context.raise(probe.failure));
};

const zeroBounds = (): BoundsRect => ({ x: 0, y: 0, width: 0, height: 0 });

/** 将父级水平布局提案转换为列轨道求解器可用的有限空间上限 */
const availableColumnSizeOf = (proposal: LayoutAxisProposal): number | undefined => {
  if (proposal.kind === LayoutAxisProposalKind.Exact) return proposal.value;
  if (proposal.kind === LayoutAxisProposalKind.Range) return proposal.max;
  return undefined;
};

/** 判断边界矩形是否具有正面积 */
const hasArea = (bounds: BoundsRect): boolean => bounds.width > 0 && bounds.height > 0;

/** 根据轨道标识、最终尺寸与轨道间距生成同序轨道布局几何 */
const trackLayoutsOf = (
  ids: ReadonlyArray<string | undefined>,
  sizes: ReadonlyArray<number>,
  gap: number,
): ReadonlyArray<CompiledTableTrackLayout> => {
  let offset = 0;
  return sizes.map((size, index) => {
    const track = { ...(ids[index] === undefined ? {} : { id: ids[index] }), index, offset, size };
    offset += size + (index < sizes.length - 1 ? gap : 0);
    return track;
  });
};

/** 结合 Core 主题与表格规格中的稀疏默认片段解析完整表格默认样式 */
const resolveTableDefaults = (
  theme: CompositeLayoutContext['theme'],
  spec:
    | Pick<IRTable, 'defaultCellStyle' | 'defaultCellLayout' | 'layout' | 'defaultVisual' | 'defaultTable'>
    | undefined,
  tableThemeDefinitions: TablesLoweringOptions['tableThemeDefinitions'] | undefined,
): TableDefaultsResolution => {
  const base = resolveTableThemeDefaults(theme, tableThemeDefinitions);
  const layers: Array<TableDefaultsLayer> = [...base.layers];

  const append = (path: string, defaults: IRTableDefaults): void => {
    layers.push({ kind: 'source', path, defaults });
  };

  if (spec?.defaultTable !== undefined) append('$spec/defaultTable', spec.defaultTable);
  if (spec?.defaultCellStyle !== undefined) {
    append('$spec/defaultCellStyle', { defaultCellStyle: spec.defaultCellStyle });
  }

  if (spec?.defaultCellLayout !== undefined) {
    append('$spec/defaultCellLayout', { defaultCellLayout: spec.defaultCellLayout });
  }

  if (spec?.layout?.borders !== undefined) {
    append('$spec/layout/borders', { layout: { borders: spec.layout.borders } });
  }

  if (spec?.defaultVisual !== undefined) append('$spec/defaultVisual', { defaultVisual: spec.defaultVisual });
  const defaults = layers.reduce<IRTableDefaults>(
    (resolvedDefaults, layer) => mergeTableDefaults(resolvedDefaults, layer.defaults),
    {},
  );

  return {
    ...(base.name === undefined ? {} : { name: base.name }),
    mode: base.mode,
    defaults,
    layers,
  };
};

/** 从已解析的默认样式层中查找指定属性路径的最终来源路径 */
const defaultsSourcePathOf = (defaults: TableDefaultsResolution, path: ReadonlyArray<string>): string | undefined => {
  for (let index = defaults.layers.length - 1; index >= 0; index -= 1) {
    const layer = defaults.layers[index];
    let current: unknown = layer.defaults;

    for (const segment of path) {
      if (current === null || typeof current !== 'object' || !Object.hasOwn(current, segment)) {
        current = undefined;
        break;
      }

      current = Reflect.get(current, segment);
    }

    if (current !== undefined) return layer.path;
  }

  return undefined;
};

/** 将边框 IR 候选转换为边框图消费的完整线条或隐藏候选 */
const parseBorderCandidate = (
  border: DeepReadonly<IRTableBorder>,
  masterColor: string,
): TableBorderCandidateResolution => {
  if (border.kind === TableBorderKind.None) return { kind: 'none', priority: border.priority ?? 0 };

  return {
    kind: 'line',
    priority: border.priority ?? 0,
    line: {
      color: masterColor,
      stroke: border.stroke ?? 'currentColor',
      width: border.width ?? 1,
      strokeOpacity: border.strokeOpacity ?? 1,
      ...(border.dashPattern === undefined ? {} : { dashPattern: [...border.dashPattern] }),
      dashOffset: border.dashOffset ?? 0,
      lineCap: 'butt',
      lineJoin: 'miter',
    },
  };
};

/** 将默认样式层中的边框转换为携带溯源路径的低优先级边框候选 */
const resolveDefaultBorderCandidate = (
  border: DeepReadonly<IRTableBorder>,
  masterColor: string,
  sourcePath: string,
): TableBorderCandidateResolution => ({
  ...parseBorderCandidate({ ...border, priority: -100 }, masterColor),
  defaults: { path: sourcePath },
});

/** 按固定四边顺序解析单元格边框为边框图候选映射 */
const resolveCellBorders = (
  borders: DeepReadonly<IRTableCellBorders>,
  masterColor: string,
  trace?: TableCellAppearanceTrace,
): Readonly<Partial<Record<TableBorderSide, TableBorderCandidateResolution>>> => ({
  ...Object.fromEntries(
    (['top', 'right', 'bottom', 'left'] as const).flatMap(side => {
      const border = borders[side];
      if (border === undefined) return [];

      const resolved = parseBorderCandidate(border, masterColor);
      const source = trace?.[`/borders/${side}`];

      return [
        [
          side,
          source?.kind === 'defaults' ? resolveDefaultBorderCandidate(border, masterColor, source.path) : resolved,
        ],
      ];
    }),
  ),
});

/** 根据单轴单元格外部尺寸计算含跨轨道传播的逐轨道贡献 */
const calculateTrackContributions = (
  cells: ReadonlyArray<SemanticTableCell>,
  tracks: ReadonlyArray<CanonicalTableTrackSize>,
  gap: number,
  axis: 'row' | 'column',
  outerSizeOf: (cell: SemanticTableCell, index: number) => number,
): ReadonlyArray<TableTrackContribution> => {
  const direct: Array<TableTrackContribution> = [];
  const constraints = cells.flatMap((cell, index) => {
    const startIndex = axis === 'column' ? cell.columnIndex : cell.rowIndex;
    const length = axis === 'column' ? cell.span.columns : cell.span.rows;
    const size = outerSizeOf(cell, index);
    if (length === 1) {
      direct.push({ trackIndex: startIndex, size });
      return [];
    }

    return [
      {
        ...(cell.id === undefined ? {} : { cellId: cell.id }),
        startIndex,
        length,
        requiredOuterSize: size,
      },
    ];
  });

  return calculateTableSpanContributions({ tracks, contributions: direct, constraints, gap }).contributions;
};

/** 校验呈现模型与规范语义单元格的数量、标识、载荷类型及原始值严格一致 */
const assertPresentedAlignment = (presented: PresentedTableModel): void => {
  if (presented.semantic.cells.length !== presented.cells.length) {
    throw new RetikzTableError('table: transaction presentation Cell count differs from semantic model');
  }

  presented.semantic.cells.forEach((cell, index) => {
    const presentedCell = presented.cells[index];

    if (presentedCell.cellId !== cell.id) {
      throw new RetikzTableError(`table: transaction presentation Cell ${index} identity differs`);
    }

    if (presentedCell.kind !== cell.payload.kind) {
      throw new RetikzTableError(`table: transaction presentation Cell ${index} kind differs`);
    }

    if (
      presentedCell.kind === TableCellPayloadKind.Value &&
      cell.payload.kind === TableCellPayloadKind.Value &&
      presentedCell.rawValue !== cell.payload.value
    ) {
      throw new RetikzTableError(`table: transaction presentation Cell ${index} raw value differs`);
    }
  });
};

/** 计算单个单元格所跨越列的总宽度（含内部列间距） */
const cellColumnWidth = (
  cell: SemanticTableCell,
  columns: ReadonlyArray<CompiledTableTrackLayout>,
  columnGap: number,
): number =>
  columns
    .slice(cell.columnIndex, cell.columnIndex + cell.span.columns)
    .reduce((total, track) => total + track.size, 0) +
  Math.max(0, cell.span.columns - 1) * columnGap;

/** 构造单个单元格的最终 Core Scope，并在需要时重放其已探测内容 */
const cellOutputOf = (
  context: CompositeOutputContext,
  probe: TableCellProbe,
  placement: TableCellContentPlacement,
): CompositeCompileChild => {
  const meta = {
    role: 'tableCell',
    ...(probe.semantic.id === undefined ? {} : { cellId: probe.semantic.id }),
    rowIndex: probe.semantic.rowIndex,
    columnIndex: probe.semantic.columnIndex,
    span: { ...probe.semantic.span },
    location: probe.semantic.location,
    roles: [...probe.semantic.roles],
    ...(probe.semantic.source === undefined ? {} : { source: probe.semantic.source }),
  };
  if (!placement.replayContent)
    return context.createScope({ ...(probe.semantic.id === undefined ? {} : { id: probe.semantic.id }), meta }, []);

  const replay = context.placeChild(probe.final);
  const transformed = context.createScope(
    {
      transforms: [
        { kind: 'translate', x: placement.translation.x, y: placement.translation.y },
        { kind: 'scale', x: placement.scale.x, y: placement.scale.y },
      ],
    },
    [replay],
  );

  return context.createScope(
    {
      ...(probe.semantic.id === undefined ? {} : { id: probe.semantic.id }),
      meta,
      ...(placement.clipBounds === undefined
        ? {}
        : {
            clip: {
              kind: 'rect',
              params: {
                x: placement.clipBounds.x,
                y: placement.clipBounds.y,
                width: placement.clipBounds.width,
                height: placement.clipBounds.height,
              },
            },
          }),
    },
    [transformed],
  );
};

/** 基于已呈现的表格模型执行两阶段约束布局、边框图求解与 Core 下沉 */
const compilePresentedTableTransaction = (
  input: InputPresentedTableTransaction,
  context: CompositeLayoutContext,
  request: CompositeLayoutRequest,
): TableTransactionCompilation => {
  const { tableId, presented, layout: inputLayout, defaultTable, plan } = input;
  assertPresentedAlignment(presented);
  const semantic = presented.semantic;
  const resolved = resolveTableLayout(inputLayout);

  const cellContentMasterColor = (index: number): string =>
    presented.cells[index].appearance.content?.defaults?.style?.color ??
    (semantic.cells[index].location === TableCellLocation.ColumnHeader
      ? defaultTable.defaults.defaultCellStyle?.columnHeader?.content?.defaults?.style?.color
      : defaultTable.defaults.defaultCellStyle?.body?.content?.defaults?.style?.color) ??
    'currentColor';
  const tableContentMasterColor =
    defaultTable.defaults.defaultCellStyle?.body?.content?.defaults?.style?.color ?? 'currentColor';

  const columnTracks = applyTableTrackOverrides(
    semantic.columns.map(() => resolved.columnSize),
    resolved.columns,
  );
  const allColumnsFixed = columnTracks.every(track => track.kind === 'fixed');
  const isContribution = request.kind === 'contribution';
  const contributionAxis = request.kind === 'contribution' ? request.axis : undefined;

  if (isContribution && contributionAxis === 'x' && allColumnsFixed) {
    const columnSizes = calculateTableTracks({
      tracks: columnTracks,
      contributions: [],
      gap: resolved.columnGap,
    });
    const width =
      columnSizes.reduce((total, size) => total + size, 0) + Math.max(0, columnSizes.length - 1) * resolved.columnGap;
    return contributionOf(request, width, 0);
  }

  const handles = presented.cells.map((cell, index) => context.getOrCreateChild('cell:' + index, () => cell.content));
  const intrinsic = presented.cells.map((_, index) => {
    if (allColumnsFixed && semantic.cells[index].layout.wrap) return undefined;
    const semanticCell = semantic.cells[index];
    return requireTableProbeResult(
      context,
      context.tryLayoutChild(handles[index], naturalLayoutProposal),
      'intrinsic Cell layout',
      tableId,
      {
        ...(semanticCell.id === undefined ? {} : { id: semanticCell.id }),
        rowIndex: semanticCell.rowIndex,
        columnIndex: semanticCell.columnIndex,
      },
    );
  });

  const columnContributions = allColumnsFixed
    ? []
    : calculateTrackContributions(
        semantic.cells,
        columnTracks,
        resolved.columnGap,
        'column',
        (cell, index) =>
          calculateTableCellOuterSize(context.getAllocationBounds(intrinsic[index]!), cell.layout.padding).width,
      );

  const availableColumnSize = availableColumnSizeOf(request.proposal.x);
  const columnSizes = calculateTableTracks({
    tracks: columnTracks,
    contributions: columnContributions,
    gap: resolved.columnGap,
    ...(availableColumnSize === undefined ? {} : { availableSize: availableColumnSize }),
  });
  const width =
    columnSizes.reduce((total, size) => total + size, 0) + Math.max(0, columnSizes.length - 1) * resolved.columnGap;

  if (isContribution && contributionAxis === 'x') {
    return contributionOf(request, width, 0);
  }

  const columns = trackLayoutsOf(
    semantic.columns.map(column => column.id),
    columnSizes,
    resolved.columnGap,
  );

  const rowDefaults = semantic.rows.map(row =>
    row.kind === TableRowKind.ColumnHeader ? resolved.headerRowSize : resolved.rowSize,
  );
  const rowTracks = applyTableTrackOverrides(rowDefaults, resolved.rows);
  const allRowsFixed = rowTracks.every(track => track.kind === 'fixed');

  if (isContribution && allRowsFixed) {
    const rowSizes = calculateTableTracks({ tracks: rowTracks, contributions: [], gap: resolved.rowGap });
    const height =
      rowSizes.reduce((total, size) => total + size, 0) + Math.max(0, rowSizes.length - 1) * resolved.rowGap;
    return contributionOf(request, width, height);
  }

  const probes: Array<TableCellProbe> = semantic.cells.map((cell, index) => {
    const contentWidth = Math.max(
      0,
      cellColumnWidth(cell, columns, resolved.columnGap) - cell.layout.padding.left - cell.layout.padding.right,
    );
    const final = cell.layout.wrap
      ? requireTableProbeResult(
          context,
          context.tryLayoutChild(handles[index], {
            x: { kind: LayoutAxisProposalKind.Range, min: 0, max: contentWidth },
            y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
          }),
          'constrained Cell layout',
          tableId,
          {
            ...(cell.id === undefined ? {} : { id: cell.id }),
            rowIndex: cell.rowIndex,
            columnIndex: cell.columnIndex,
          },
        )
      : intrinsic[index]!;

    return { semantic: cell, final };
  });

  const rowContributions = allRowsFixed
    ? []
    : calculateTrackContributions(
        semantic.cells,
        rowTracks,
        resolved.rowGap,
        'row',
        (cell, index) =>
          calculateTableCellOuterSize(context.getAllocationBounds(probes[index].final), cell.layout.padding).height,
      );
  const rowSizes = calculateTableTracks({ tracks: rowTracks, contributions: rowContributions, gap: resolved.rowGap });
  const height = rowSizes.reduce((total, size) => total + size, 0) + Math.max(0, rowSizes.length - 1) * resolved.rowGap;

  if (isContribution) {
    return contributionOf(request, width, height);
  }

  const rows = trackLayoutsOf(
    semantic.rows.map(row => row.id),
    rowSizes,
    resolved.rowGap,
  );

  const boxes = probes.map(probe => {
    const box = calculateTableCellBox({
      rows,
      columns,
      rowIndex: probe.semantic.rowIndex,
      columnIndex: probe.semantic.columnIndex,
      rowSpan: probe.semantic.span.rows,
      columnSpan: probe.semantic.span.columns,
      rowGap: resolved.rowGap,
      columnGap: resolved.columnGap,
    });

    const contentBox = calculateTableCellContentBox(box, probe.semantic.layout.padding);
    return { box, contentBox };
  });
  const backgrounds = boxes.map(({ box }, index) =>
    emitTableCellBackground(presented.cells[index].appearance.background, box, cellContentMasterColor(index)),
  );
  const defaultBorders = defaultTable.defaults.layout?.borders;
  const explicitHorizontalBorder = resolved.borders?.horizontal;
  const defaultHorizontalBorder = defaultBorders?.horizontal ?? undefined;
  const explicitVerticalBorder = resolved.borders?.vertical;
  const defaultVerticalBorder = defaultBorders?.vertical ?? undefined;

  const resolveDefaultBorder = (border: DeepReadonly<IRTableBorder>, path: ReadonlyArray<string>) => {
    const sourcePath = defaultsSourcePathOf(defaultTable, path);
    return sourcePath === undefined
      ? parseBorderCandidate(border, tableContentMasterColor)
      : resolveDefaultBorderCandidate(border, tableContentMasterColor, sourcePath);
  };

  const horizontalBorder =
    explicitHorizontalBorder === undefined
      ? defaultHorizontalBorder === undefined
        ? undefined
        : resolveDefaultBorder(defaultHorizontalBorder, ['layout', 'borders', 'horizontal'])
      : parseBorderCandidate(explicitHorizontalBorder, tableContentMasterColor);
  const verticalBorder =
    explicitVerticalBorder === undefined
      ? defaultVerticalBorder === undefined
        ? undefined
        : resolveDefaultBorder(defaultVerticalBorder, ['layout', 'borders', 'vertical'])
      : parseBorderCandidate(explicitVerticalBorder, tableContentMasterColor);

  const defaults = {
    outer: Object.fromEntries(
      (['top', 'right', 'bottom', 'left'] as const).flatMap(side => {
        const explicit = resolved.borders?.outer?.[side];
        const border = explicit ?? defaultBorders?.outer?.[side] ?? undefined;
        if (border === undefined) return [];
        if (explicit !== undefined) return [[side, parseBorderCandidate(explicit, tableContentMasterColor)] as const];

        const path = defaultsSourcePathOf(defaultTable, ['layout', 'borders', 'outer', side]);

        return [
          [
            side,
            path === undefined
              ? parseBorderCandidate(border, tableContentMasterColor)
              : resolveDefaultBorderCandidate(border, tableContentMasterColor, path),
          ],
        ];
      }),
    ),
    ...(horizontalBorder === undefined ? {} : { horizontal: horizontalBorder }),
    ...(verticalBorder === undefined ? {} : { vertical: verticalBorder }),
  };

  const graph = buildTableBorderGraph({
    rows,
    columns,
    cells: semantic.cells.map((cell, index) => ({
      ...(cell.id === undefined ? {} : { cellId: cell.id }),
      rowIndex: cell.rowIndex,
      columnIndex: cell.columnIndex,
      rowSpan: cell.span.rows,
      columnSpan: cell.span.columns,
      ...(presented.cells[index].appearance.borders === undefined
        ? {}
        : {
            borders: resolveCellBorders(
              presented.cells[index].appearance.borders,
              cellContentMasterColor(index),
              plan.cells[index].trace.appearance,
            ),
          }),
    })),
    mode: resolved.borders?.mode ?? defaultBorders?.mode ?? TableBorderMode.Collapse,
    defaults,
  });

  const borderResult =
    graph.edges.length === 0
      ? undefined
      : requireTableProbeResult(
          context,
          context.tryLayoutChild(
            context.getOrCreateChild('border:' + width + ':' + height, () =>
              emitTableBorderScope(graph.edges, tableId),
            ),
            naturalLayoutProposal,
          ),
          'Border Scope layout',
          tableId,
          undefined,
        );

  const allocationBounds: BoundsRect = { x: 0, y: 0, width, height };
  const placements = probes.flatMap(({ semantic: cell, final }, index) => {
    const { contentBox } = boxes[index];
    return cell.layout.overflow !== 'visible' && (contentBox.width === 0 || contentBox.height === 0)
      ? []
      : [{ layout: final }];
  });
  if (borderResult) placements.push({ layout: borderResult });
  return {
    kind: 'layout',
    layout: {
      allocationBounds,
      placements,
      outputInput: { input, rows, columns, probes, boxes, graph, borderResult, backgrounds },
    },
  };
};

/** 按表格选定布局组装根作用域、单元格背景、内容与边框，并在需要时生成布局清单产物 */
export const composeTable = (
  _: unknown,
  { allocationBounds, outputInput }: CompositeLayout<TableLayoutOutput>,
  context: CompositeOutputContext,
): CompositeOutput<TableLayoutManifestOutput> => {
  const { input, rows, columns, probes, boxes, graph, borderResult, backgrounds } = outputInput;
  const { tableId, meta, presented, theme, defaultTable, plan } = input;
  const semantic = presented.semantic;
  const manifestThemeName = defaultTable.name;
  const placements: Array<CompiledTableCellLayout> | undefined = context.shouldCaptureArtifacts ? [] : undefined;
  const cellPlacements: Array<TableCellContentPlacement> = [];
  const backgroundOutputs: Array<IRChild> = [];
  probes.forEach((probe, index) => {
    const { box, contentBox } = boxes[index];

    const hidden = probe.semantic.layout.overflow !== 'visible' && (contentBox.width === 0 || contentBox.height === 0);
    const actual = hidden ? zeroBounds() : context.getAllocationBounds(probe.final);
    const visualBounds = placements && !hidden ? (context.measureVisualBounds(probe.final) ?? zeroBounds()) : actual;
    const placement = placeTableCellContent({
      sourceAllocationBounds: actual,
      sourceVisualOverflowBounds: visualBounds,
      contentBox,
      horizontalAlign: probe.semantic.layout.horizontalAlign,
      verticalAlign: probe.semantic.layout.verticalAlign,
      fit: probe.semantic.layout.fit,
      overflow: probe.semantic.layout.overflow,
    });

    cellPlacements.push(placement);
    const background = backgrounds[index];
    if (background !== undefined) backgroundOutputs.push(background);

    if (placements !== undefined) {
      const visualOverflowBounds =
        background === undefined
          ? placement.visualOverflowBounds
          : hasArea(placement.visualOverflowBounds)
            ? (mergeBoundsRects(placement.visualOverflowBounds, box) ?? { ...box })
            : { ...box };

      placements.push({
        ...(probe.semantic.id === undefined ? {} : { cellId: probe.semantic.id }),
        box,
        contentBox,
        sourceAllocationBounds: { ...actual },
        sourceVisualOverflowBounds: { ...visualBounds },
        contentAllocationBounds: placement.contentAllocationBounds,
        visualOverflowBounds,
      });
    }
  });

  const cellOutputs = probes.map((probe, index) => cellOutputOf(context, probe, cellPlacements[index]));
  const root = context.createScope(
    {
      localNamespace: true,
      ...(tableId === undefined ? {} : { id: tableId }),
      ...(meta === undefined ? {} : { meta }),
    },
    [
      emitTableBoundsSentinel(allocationBounds),
      ...backgroundOutputs,
      ...cellOutputs,
      ...(borderResult === undefined ? [] : [context.placeChild(borderResult)]),
    ],
  );

  if (placements === undefined) {
    return { children: [root] };
  }

  let visual: BoundsRect | undefined;
  placements.forEach(cell => {
    if (hasArea(cell.visualOverflowBounds)) {
      visual = mergeBoundsRects(visual, cell.visualOverflowBounds);
    }
  });
  if (borderResult) {
    const bounds = context.measureVisualBounds(borderResult);
    if (bounds && hasArea(bounds)) visual = mergeBoundsRects(visual, bounds);
  }

  const layout: CompiledTableLayout = {
    allocationBounds,
    visualOverflowBounds: visual ?? zeroBounds(),
    rows,
    columns,
    cells: placements,
  };

  return {
    children: [root],
    artifact: buildTableLayoutManifest(tableId, semantic, layout, graph.edges, {
      ...(manifestThemeName === undefined ? {} : { name: manifestThemeName }),
      themeMode: theme.mode,
      defaultTable,
      presented,
      plans: plan.cells,
      encodings: plan.encodings,
      legendDescriptors: plan.legendDescriptors,
    }),
  };
};

/**
 * 编排表格默认样式、结构解析、规则与视觉编码、格式化、呈现与两阶段布局事务
 * @param spec 顶层表格组合 IR
 * @param datasets 按数据集引用名索引的外部行数据集
 * @param options 表格扩展定义与数据选项
 * @param context Core 组合布局上下文，提供主题与子项探测能力
 * @param request 当前复合布局请求
 * @returns 表格的尺寸贡献或包含轨道、单元格与边框句柄的布局结果
 */
export const layoutTableTransaction = (
  spec: IRTable,
  datasets: Datasets,
  options: TablesLoweringOptions,
  context: CompositeLayoutContext,
  request: CompositeLayoutRequest,
): TableTransactionCompilation => {
  const defaultTable = resolveTableDefaults(context.theme, spec, options.tableThemeDefinitions);
  const semantic = resolveTableStructure(spec.structure, {
    defaultCellLayout: defaultTable.defaults.defaultCellLayout,
    data: spec.data,
    datasets,
    preparedData:
      (context.runtimeInput as PreparedTableData | undefined) ?? prepareTableDataSync(spec, datasets, options),
    structureDefinitions: options.structureDefinitions,
    skipBuiltinSchemaValidation: true,
  });

  if (request.kind === 'contribution') {
    const resolved = resolveTableLayout(spec.layout);
    const columnTracks = applyTableTrackOverrides(
      semantic.columns.map(() => resolved.columnSize),
      resolved.columns,
    );
    const allColumnsFixed = columnTracks.every(track => track.kind === 'fixed');
    if (allColumnsFixed) {
      const columnSizes = calculateTableTracks({
        tracks: columnTracks,
        contributions: [],
        gap: resolved.columnGap,
      });
      const width =
        columnSizes.reduce((total, size) => total + size, 0) + Math.max(0, columnSizes.length - 1) * resolved.columnGap;
      if (request.axis === 'x') {
        return contributionOf(request, width, 0);
      }

      const rowDefaults = semantic.rows.map(row =>
        row.kind === TableRowKind.ColumnHeader ? resolved.headerRowSize : resolved.rowSize,
      );
      const rowTracks = applyTableTrackOverrides(rowDefaults, resolved.rows);
      if (rowTracks.every(track => track.kind === 'fixed')) {
        const rowSizes = calculateTableTracks({ tracks: rowTracks, contributions: [], gap: resolved.rowGap });
        const height =
          rowSizes.reduce((total, size) => total + size, 0) + Math.max(0, rowSizes.length - 1) * resolved.rowGap;
        return contributionOf(request, width, height);
      }
    }
  }

  const categoricalPalette = defaultTable.defaults.defaultVisual?.categorical;
  const sequentialPalette = defaultTable.defaults.defaultVisual?.sequential;
  const categoricalColors = categoricalPalette === null ? undefined : categoricalPalette;
  const sequentialColors =
    sequentialPalette === undefined || sequentialPalette === null
      ? undefined
      : ([sequentialPalette[0], sequentialPalette[1]] as const);
  const plan = resolveTableCellPlans(semantic, {
    rules: spec.rules,
    encodings: spec.encodings,
    visualScaleDefinitions: options.visualScaleDefinitions,
    defaultTable,

    scaleContext: {
      ...(categoricalColors === undefined ? {} : { categoricalColors }),
      ...(sequentialColors === undefined ? {} : { sequentialColors }),
    },
  });
  const formatted = formatTable(semantic, { cells: plan.cells, formatterDefinitions: options.formatterDefinitions });
  const presented = presentTable(formatted, {
    cells: presentationInputsOfTableCellPlans(plan.cells),
    presentationDefinitions: options.presentationDefinitions,
  });

  return compilePresentedTableTransaction(
    {
      ...(spec.id === undefined ? {} : { tableId: spec.id }),
      ...(spec.meta === undefined ? {} : { meta: spec.meta }),
      ...(spec.layout === undefined ? {} : { layout: spec.layout }),
      presented,
      theme: context.theme,
      defaultTable,
      plan,
    },
    context,
    request,
  );
};
