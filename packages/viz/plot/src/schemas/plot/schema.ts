import { BoxSpacingValueSchema, CompositeBaseSchema } from '@retikz/core';
import { DataExecutionSchema, DataReferenceSchema, DataTransformDeclarationSchema } from '@retikz/data';
import { NonBlankStringSchema, NonNegativeNumberSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer, input as ZodInput, RefinementCtx, ZodArray, ZodObject, ZodUnion } from 'zod';
import { array, literal, strictObject, union } from 'zod';

import type { IRPlotCoordinateOperation } from '../coordinate';
import {
  BuiltinPlotCoordinate,
  PlotCoordinateOperationSchema,
  Polar2DCellProjectionOptionsSchema,
  Polar2DSegmentProjectionOptionsSchema,
} from '../coordinate';
import { GuideSchema, PlotGuide } from '../guide';
import type { IRPlotMark } from '../mark';
import { MarkSchema, PlotMark } from '../mark';
import { PlotScaleOperationSchema } from '../scale';
import { PlotAxisRulesSchema, PlotDefaultsSchema } from '../theme';
import { collectPlotViewEntries, collectPlotViewIds, PlotViewSchema } from '../view';
import { PLOT_NAMESPACE, PlotType } from './constants';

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

/** 校验图元和坐标轴引用的 viewId 已注册 */
const refinePlotCoordinateViews = (
  spec: {
    view?: ZodInfer<typeof PlotViewSchema>;
    marks: ReadonlyArray<{ viewId?: string }>;
    guides?: ReadonlyArray<{ type: string; viewId?: string }>;
  },
  ctx: RefinementCtx,
): void => {
  let viewIds: Set<string> | undefined;
  const isRegisteredView = (viewId: string): boolean => {
    if (spec.view === undefined) return viewId === 'default';
    viewIds ??= collectPlotViewIds(spec.view);
    return viewIds.has(viewId);
  };

  spec.marks.forEach((mark, index) => {
    if (mark.viewId !== undefined && !isRegisteredView(mark.viewId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['marks', index, 'viewId'],
        message: `viewId "${mark.viewId}" does not reference a registered coordinate view`,
      });
    }
  });

  spec.guides?.forEach((guide, index) => {
    if (guide.type !== PlotGuide.Axis) return;
    if (guide.viewId !== undefined && !isRegisteredView(guide.viewId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['guides', index, 'viewId'],
        message: `viewId "${guide.viewId}" does not reference a registered coordinate view`,
      });
    }
  });
};

/** 校验内置坐标系下图元的 projectionOptions 合法性；自定义坐标系留待编译期按运行时 CoordinateDefinition 校验 */
const refinePlotProjectionOptions = (
  spec: {
    coordinate?: IRPlotCoordinateOperation;
    view?: ZodInfer<typeof PlotViewSchema>;
    marks: ReadonlyArray<IRPlotMark>;
  },
  ctx: RefinementCtx,
): void => {
  let viewCoordinateMap: Map<string, IRPlotCoordinateOperation> | undefined;
  const findBoundCoordinate = (viewId: string | undefined): IRPlotCoordinateOperation | undefined => {
    if (spec.coordinate !== undefined) {
      return viewId === undefined || viewId === 'default' ? spec.coordinate : undefined;
    }
    if (spec.view === undefined) return undefined;
    if (viewCoordinateMap === undefined) {
      viewCoordinateMap = new Map(collectPlotViewEntries(spec.view).map(entry => [entry.id, entry.coordinate]));
    }
    return viewCoordinateMap.get(viewId ?? spec.view.defaultView);
  };

  spec.marks.forEach((mark, index) => {
    if (mark.type === PlotMark.Point) return;
    const projectionOptions = mark.properties?.projectionOptions;
    if (projectionOptions === undefined) return;

    const coordinate = findBoundCoordinate(mark.viewId);
    if (coordinate === undefined) return;

    const target = mark.type === PlotMark.Interval ? 'cell' : 'segment';
    let schema: typeof Polar2DCellProjectionOptionsSchema | typeof Polar2DSegmentProjectionOptionsSchema | null;
    switch (coordinate.type) {
      case BuiltinPlotCoordinate.Cartesian2D:
      case BuiltinPlotCoordinate.Cartesian1D:
        schema = null;
        break;
      case BuiltinPlotCoordinate.Polar1D:
        schema = target === 'segment' ? Polar2DSegmentProjectionOptionsSchema : null;
        break;
      case BuiltinPlotCoordinate.Polar2D:
        schema = target === 'cell' ? Polar2DCellProjectionOptionsSchema : Polar2DSegmentProjectionOptionsSchema;
        break;
      default:
        return;
    }

    if (schema === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['marks', index, 'properties', 'projectionOptions'],
        message: `${target} projection options are not supported under "${coordinate.type}" coordinate`,
      });
      return;
    }

    const parsed = schema.safeParse(projectionOptions);
    if (parsed.success) return;
    for (const issue of parsed.error.issues) {
      ctx.addIssue({
        code: 'custom',
        path: ['marks', index, 'properties', 'projectionOptions', ...issue.path],
        message: `invalid ${target} projection options for "${coordinate.type}" coordinate: ${issue.message}`,
      });
    }
  });
};

/** 分作用域数据变换执行配置（根管线与图元管线独立） */
export const PlotScopedDataExecutionSchema = strictObject({
  root: DataExecutionSchema.describe('Execution defaults for the plot root transform pipeline'),
  marks: DataExecutionSchema.describe('Independent execution defaults for all mark-local pipelines, including facets'),
}).describe('Separate root and mark transform execution defaults; neither scope inherits from the other');

/** Plot 数据变换执行配置 */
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
    "The panel's intrinsic width in user units, used as the plot area sizing basis when this node is composed alongside others. Omit to fall back to options.layout.width, then the built-in default.",
  ),
  height: PositiveNumberSchema.optional().describe(
    "The panel's intrinsic height in user units, used as the plot area sizing basis when this node is composed alongside others. Omit to fall back to options.layout.height, then the built-in default.",
  ),
  padding: BoxSpacingValueSchema.optional().describe(
    'Outer padding in user units, theme spacing tokens, or per-side box spacing for plot coordinate frame calculation; specified sides set explicit frame margins while omitted sides keep automatic axis/legend reserve',
  ),
  axisGap: NonNegativeNumberSchema.optional().describe(
    'Outward gap in user units between axes sharing the same edge or origin side; defaults to 0',
  ),
  guides: array(GuideSchema)
    .optional()
    .describe(
      'Guide layers (axes with optional grid lines, and legends), derived from scales + coordinate + non-positional channels; omit for no guides. Grid lines draw behind marks; axis lines / ticks / labels and legends sit around the plot area.',
    ),
});

const plotMarksField = array(MarkSchema)
  .min(1)
  .describe(
    'Mark layers (point, path, link, or interval). Drawn in array order by default; marks within a scope sort stably by per-mark zIndex, while root overlay scopes sort stably by overlay.zIndex.',
  );

type PlotCommonShape = typeof PlotBaseSchema.shape & { marks: ZodArray<typeof MarkSchema> };

const CoordinatePlotSchema: ZodObject<PlotCommonShape & { coordinate: typeof PlotCoordinateOperationSchema }> =
  PlotBaseSchema.extend({
    coordinate: PlotCoordinateOperationSchema.describe('Single-coordinate shorthand; mutually exclusive with view'),
    marks: plotMarksField,
  }).describe('Single-coordinate Plot IR root');

const ViewPlotSchema: ZodObject<PlotCommonShape & { view: typeof PlotViewSchema }> = PlotBaseSchema.extend({
  view: PlotViewSchema.describe(
    'Coordinate view registry for Plot-internal coordinate views referenced by marks and axis guides; mutually exclusive with coordinate',
  ),
  marks: plotMarksField,
}).describe('Multi-view or arranged Plot IR root');

/** Plot 根配置 */
export const PlotSchema: ZodUnion<readonly [typeof CoordinatePlotSchema, typeof ViewPlotSchema]> = union([
  CoordinatePlotSchema,
  ViewPlotSchema,
])
  .superRefine((spec, ctx) => {
    refinePlotScaleNames(spec.scales, ctx);
    refinePlotCoordinateViews('view' in spec ? spec : { ...spec, view: undefined }, ctx);
    refinePlotProjectionOptions(spec, ctx);
  })
  .describe(
    'Plot IR root: a JSON-serializable, data-free grammar-of-graphics composite node (namespace "plot"); bound to external data and lowered to core Scope/Node/Path/Step/Coordinate at compile time via createPlotCompositeDefinitions',
  );

/** Plot 级共享或分作用域的数据变换执行配置 */
export type IRPlotDataExecution = ZodInfer<typeof PlotDataExecutionSchema>;

/** Plot IR 根节点（plot composite 节点） */
export type IRPlot =
  | (ZodInput<typeof CoordinatePlotSchema> & { view?: never })
  | (ZodInput<typeof ViewPlotSchema> & { coordinate?: never });
