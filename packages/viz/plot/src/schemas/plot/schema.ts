import { CompositeBaseSchema } from '@retikz/core';
import { DataExecutionSchema, DataReferenceSchema, DataTransformDeclarationSchema } from '@retikz/data';
import { NonBlankStringSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer, input as ZodInput, RefinementCtx, ZodArray, ZodObject } from 'zod';
import { array, literal, strictObject, union } from 'zod';

import { formatTrackViewId } from '../../shared';
import { PlotCoordinateOperationSchema } from '../coordinate';
import { GuideSchema, PlotGuide } from '../guide';
import { MarkSchema } from '../mark';
import { PlotScaleOperationSchema } from '../scale';
import { PlotAxisRulesSchema, PlotDefaultsSchema } from '../theme';
import { CoordinateArrangementKind, PlotViewSchema } from '../view';
import { PLOT_NAMESPACE, PlotType } from './constants';

/** 分别配置 Plot 根管线与各图层局部管线的数据执行默认项 */
export const PlotScopedDataExecutionSchema = strictObject({
  root: DataExecutionSchema.describe('Execution defaults for the plot root transform pipeline'),
  marks: DataExecutionSchema.describe('Independent execution defaults for all mark-local pipelines, including facets'),
}).describe('Separate root and mark transform execution defaults; neither scope inherits from the other');

/** Plot 级共享或分作用域的数据变换执行默认配置 */
export const PlotDataExecutionSchema = union([DataExecutionSchema, PlotScopedDataExecutionSchema]).describe(
  'Shared execution defaults or independent root and marks defaults; individual declarations override their scope',
);

// 保持图元 schema 的命名边界，避免根声明重复展开全部步骤与目标联合
const PlotBaseSchema = CompositeBaseSchema.extend({
  namespace: literal(PLOT_NAMESPACE).describe(
    'Tier 2 domain namespace; routes this node to the plot lowering registered via CompileOptions.composites',
  ),
  type: literal(PlotType.Plot).describe(
    'Composite type within the plot namespace: the top-level grammar-of-graphics spec node',
  ),
  id: NonBlankStringSchema.optional().describe('Optional plot handle used as the outer scope id and anchor target'),
  /** @todo 多表数据源: 后续支持根级默认 `Plot.data?` 与图元局部 `mark.data?: DataReferenceSchema` 覆盖，需在 ADR 中明确与 `Plot.transform`、Facet 切分/广播、`preparePlotData` 多源准备及 `lineage` / `locator` 的边界契约 */
  data: DataReferenceSchema.describe(
    'Data binding: a named reference to an externally-supplied dataset plus an optional data model. The dataset values never enter the IR; they are injected at compile time via createPlotCompositeDefinitions(datasets).',
  ),
  dataExecution: PlotDataExecutionSchema.optional().describe(
    'Shared or scope-specific execution defaults for data transforms owned by this plot',
  ),
  transform: array(DataTransformDeclarationSchema)
    .optional()
    .describe(
      'Ordered data-transform operation pipeline applied to the bound dataset before scale inference and mark lowering; omit for no transform',
    ),
  scales: array(PlotScaleOperationSchema).describe(
    'Named scale ops; built-ins are statically validated, custom types are validated at lowering against runtime scale definitions. Referenced by coordinate roles and non-positional channels by name',
  ),
  /** @todo 视觉默认与规则体系: `defaultPlot` 与 `plotRules` 待 Core 视觉系统设计完成后统一重新设计 */
  defaultPlot: PlotDefaultsSchema.optional().describe(
    'Sparse Plot Source visual defaults for existing plot area, typography, axes, legends, and palettes',
  ),
  plotRules: PlotAxisRulesSchema.optional().describe(
    'Ordered Plot Source Axis rules for existing axes selected by dimension',
  ),
  width: PositiveNumberSchema.optional().describe(
    "The panel's intrinsic width in user units, used as the plot area sizing basis when this node is composed alongside others. Omit to fall back to the createPlotCompositeDefinitions global width, then the built-in default.",
  ),
  height: PositiveNumberSchema.optional().describe(
    "The panel's intrinsic height in user units, used as the plot area sizing basis when this node is composed alongside others. Omit to fall back to the createPlotCompositeDefinitions global height, then the built-in default.",
  ),
  coordinate: PlotCoordinateOperationSchema.optional().describe(
    'Single-coordinate shorthand; required when view is omitted and forbidden when view is present',
  ),
  view: PlotViewSchema.optional().describe(
    'Coordinate view registry for Plot-internal coordinate views referenced by marks and axis guides',
  ),
  guides: array(GuideSchema)
    .optional()
    .describe(
      'Guide layers (axes with optional grid lines, and legends), derived from scales + coordinate + non-positional channels; omit for no guides. Grid lines draw behind marks; axis lines / ticks / labels and legends sit around the plot area.',
    ),
});

/** 校验同一 Plot 内比例尺名称唯一性 */
const refinePlotScaleNames = (scales: ReadonlyArray<{ name: string }>, ctx: RefinementCtx): void => {
  const scaleNames = new Set<string>();
  scales.forEach((scale, index) => {
    if (scaleNames.has(scale.name)) {
      ctx.addIssue({
        code: 'custom',
        path: ['scales', index, 'name'],
        message: `scale name "${scale.name}" must be unique within a plot`,
      });
    }

    scaleNames.add(scale.name);
  });
};

/** 校验 coordinate 简写与 view 互斥，以及图元和坐标轴引用的 coordinateView 已注册 */
const refinePlotCoordinateViews = (
  spec: {
    coordinate?: unknown;
    view?: ZodInfer<typeof PlotViewSchema>;
    marks: ReadonlyArray<{ coordinateView?: string }>;
    guides?: ReadonlyArray<{ type: string; coordinateView?: string }>;
  },
  ctx: RefinementCtx,
): void => {
  if (spec.coordinate === undefined && spec.view === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['coordinate'],
      message: 'IRPlot requires either coordinate shorthand or view',
    });
  }

  if (spec.coordinate !== undefined && spec.view !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['view'],
      message: 'IRPlot cannot use coordinate shorthand and view together',
    });
  }

  const viewIds =
    spec.view !== undefined
      ? new Set([
          ...(spec.view.views ?? []).map(view => view.id),
          ...(spec.view.arrangements ?? []).flatMap(arrangement =>
            arrangement.kind === CoordinateArrangementKind.Tracks
              ? arrangement.tracks.map(track => formatTrackViewId(arrangement, track))
              : [],
          ),
        ])
      : new Set(['default']);

  spec.marks.forEach((mark, index) => {
    if (mark.coordinateView !== undefined && !viewIds.has(mark.coordinateView)) {
      ctx.addIssue({
        code: 'custom',
        path: ['marks', index, 'coordinateView'],
        message: `coordinateView "${mark.coordinateView}" does not reference a registered coordinate view`,
      });
    }
  });

  spec.guides?.forEach((guide, index) => {
    if (guide.type !== PlotGuide.Axis) return;
    if (guide.coordinateView !== undefined && !viewIds.has(guide.coordinateView)) {
      ctx.addIssue({
        code: 'custom',
        path: ['guides', index, 'coordinateView'],
        message: `coordinateView "${guide.coordinateView}" does not reference a registered coordinate view`,
      });
    }
  });
};

/** 校验不携带实际数据的可序列化绘图组合节点，编译时绑定外部数据并降低为 Core 图元 */
export const PlotSchema: ZodObject<typeof PlotBaseSchema.shape & { marks: ZodArray<typeof MarkSchema> }> =
  PlotBaseSchema.extend({
    marks: array(MarkSchema)
      .min(1)
      .describe('Mark layers, drawn in array order (stable z-order): point, path, or interval'),
  })
    .superRefine((spec, ctx) => {
      refinePlotScaleNames(spec.scales, ctx);
      refinePlotCoordinateViews(spec, ctx);
    })
    .describe(
      'Plot IR root: a JSON-serializable, data-free grammar-of-graphics composite node (namespace "plot"); bound to external data and lowered to core Scope/Node/Path/Step/Coordinate at compile time via createPlotCompositeDefinitions',
    );

/** Plot 级共享或分作用域的数据变换执行配置 */
export type IRPlotDataExecution = ZodInfer<typeof PlotDataExecutionSchema>;

/** Plot IR 根节点（plot composite 节点） */
export type IRPlot = Omit<ZodInfer<typeof PlotSchema>, 'coordinate' | 'view' | 'scales'> &
  Pick<ZodInput<typeof PlotSchema>, 'coordinate' | 'view' | 'scales'>;
