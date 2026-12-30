import { JsonObjectSchema } from '@retikz/foundation';
import type { JsonObject } from '@retikz/foundation';
import { preprocess, strictObject } from 'zod';
import type { RefinementCtx, ZodObject, ZodType, infer as ZodInfer, input as ZodInput } from 'zod';

import { NodeLabelConfigSchema } from '../node/label';
import { NodeSchema } from '../node/node';
import { ArrowDetailSchema } from '../path/arrow';
import { PathLabelSchema } from '../path/label';
import { PathMarkPlacementSchema } from '../path/mark';
import { PathBaseSchema, PathGeometrySchema, PathTransformSchema } from '../path/path';
import { CascadingGraphicStyleSchema } from '../style/graphic';
import { CssColorSchema, PositionDistanceSchema } from '../style/primitives';
import { COMPOSITE_DEFAULT_KEY_PATTERN, isValidCompositeDefaultKey, rejectPrototypeKey } from './class';
import type { CompositeDefaultKey } from './class';

const CORE_STYLE_DEFAULT_KEYS = new Set(['style', 'position', 'node', 'path']);

/** 导出 JSON Schema 时只开放复合默认键 */
export const defaultsKeyConstraints = {
  additionalProperties: false,
  patternProperties: { [COMPOSITE_DEFAULT_KEY_PATTERN.source]: { type: 'object' } },
};

/** 声明式输入与类型化主题共用动态键边界 */
export const isValidDefaultsKey = (key: string, allowsReset: boolean): boolean =>
  CORE_STYLE_DEFAULT_KEYS.has(key) || (allowsReset && key === 'reset') || isValidCompositeDefaultKey(key);

/** 格式化无效默认通道键的错误提示 */
export const describeInvalidDefaultsKey = (key: string, allowsReset: boolean): string =>
  key === 'reset' && !allowsReset
    ? "Channel 'reset' is only allowed in Scope.defaults, not in theme.defaults or theme.classes."
    : `Invalid default channel '${key}'. Expected a Core channel ('style', 'position', 'node', 'path'${allowsReset ? ", 'reset'" : ''}) or 'namespace:type'.`;

/** 检查 Core 通道以外的动态键，只有作用域额外允许 reset */
export const refineDefaultsKeys = (defaults: object, context: RefinementCtx, allowsReset: boolean): void => {
  for (const key of Object.keys(defaults)) {
    if (isValidDefaultsKey(key, allowsReset)) continue;
    context.addIssue({
      code: 'custom',
      path: [key],
      message: describeInvalidDefaultsKey(key, allowsReset),
    });
  }
};

/** 定位默认配置（供 Node、Coordinate 与 Scope 方向平移共用） */
export const PositionDefaultSchema = strictObject({
  distance: PositionDistanceSchema.optional().describe(
    'Default center-to-center distance for directional positioning ({ direction, of }) on nodes, coordinates, and scopes.',
  ),
}).describe('Default configuration applied to positioning across nodes, coordinates, and scopes.');

/** 节点标签默认样式配置 */
export const NodeLabelDefaultSchema = NodeLabelConfigSchema.safeExtend({
  color: CssColorSchema.optional().describe('Master color for node labels; textColor falls back to it.'),
});

/** 路径与步骤标签默认样式配置 */
export const PathLabelDefaultSchema = PathLabelSchema.omit({ text: true }).extend({
  color: CssColorSchema.optional().describe('Master color for path and step labels; textColor falls back to it.'),
});

/** 路径沿线标记默认配置（不含必填 position） */
export const PathMarkDefaultSchema = PathMarkPlacementSchema.omit({ position: true }).describe(
  'Defaults for existing along-path marks (path.marks), including mark style and placement (positionMode, positionGeometry, rotate); does not affect endpoint arrows or create missing marks.',
);

/** 节点默认配置 */
export const NodeDefaultSchema = strictObject(NodeSchema.shape)
  .pick({
    shape: true,
    boundary: true,
    rotate: true,
    scale: true,
    style: true,
    layout: true,
  })
  .extend({
    label: NodeLabelDefaultSchema.optional().describe('Defaults for existing node labels; does not create labels.'),
  });

/** 路径默认配置 */
export const PathDefaultSchema = strictObject({
  style: PathBaseSchema.shape.style,
  cornerRadius: PathGeometrySchema.shape.cornerRadius,
  ...PathTransformSchema.shape,
  label: PathLabelDefaultSchema.optional().describe('Defaults for existing path and step labels.'),
  arrow: ArrowDetailSchema.optional().describe(
    'Defaults for existing endpoint arrows (arrow.start / arrow.end) only; does not affect path.marks or create missing arrows.',
  ),
  mark: PathMarkDefaultSchema.optional(),
});

/** 根主题、具名类与作用域共用的内置通道 */
export const styleDefaultsBaseShape = {
  style: CascadingGraphicStyleSchema.optional().describe('Shared graphic defaults inherited by nodes and paths.'),
  position: PositionDefaultSchema.optional().describe(
    'Default positioning configuration inherited by nodes, coordinates, and scopes.',
  ),
  node: NodeDefaultSchema.optional().describe(
    'Default configuration applied to nodes. Independent from the path channel.',
  ),
  path: PathDefaultSchema.optional().describe(
    'Default configuration applied to path-like drawables. Includes label, arrow, and mark defaults.',
  ),
};

/** 预处理默认样式对象：拒绝 `__proto__` 并在 `.catchall(JsonObjectSchema)` 前拦截非法未知键以保留通道纠错提示 */
export const preprocessDefaultsObject = <TValue>(
  value: TValue,
  context: RefinementCtx,
  allowsReset: boolean,
): unknown => {
  const raw: unknown = value;
  rejectPrototypeKey(raw, context);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return raw;

  let stripped: Record<string, unknown> | undefined;
  for (const key of Object.keys(raw)) {
    if (isValidDefaultsKey(key, allowsReset)) continue;
    context.addIssue(
      key === 'reset' && !allowsReset
        ? { code: 'unrecognized_keys', keys: ['reset'], message: describeInvalidDefaultsKey('reset', false) }
        : { code: 'custom', path: [key], message: describeInvalidDefaultsKey(key, allowsReset) },
    );
    stripped ??= { ...(raw as Record<string, unknown>) };
    Reflect.deleteProperty(stripped, key);
  }
  return stripped ?? raw;
};

/** 全局默认值和具名类共用的稀疏样式，不允许作用域屏障 */
export const StyleDefaultsSchema: ZodType<IRStyleDefaults, IRStyleDefaults> = preprocess(
  (value: IRStyleDefaults, context: RefinementCtx) => preprocessDefaultsObject(value, context, false),
  strictObject(styleDefaultsBaseShape)
    .catchall(JsonObjectSchema)
    .superRefine((value, context) => refineDefaultsKeys(value, context, false))
    .meta({ ...defaultsKeyConstraints, description: 'Core styles and opt-in namespace:type defaults without reset.' }),
);

/** 定位默认配置 */
export type IRPositionDefault = ZodInfer<typeof PositionDefaultSchema>;

/** 节点主体、布局与已有标签的默认配置 */
export type IRNodeDefault = ZodInput<typeof NodeDefaultSchema>;

/** 路径主体、几何及已有标签、端点箭头和沿线标记的默认配置 */
export type IRPathDefault = ZodInput<typeof PathDefaultSchema>;

/** 节点已有标签的默认配置 */
export type IRNodeLabelDefault = ZodInput<typeof NodeLabelDefaultSchema>;

/** 路径与步骤已有标签的默认配置 */
export type IRPathLabelDefault = ZodInput<typeof PathLabelDefaultSchema>;

/** 路径已有沿线标记的默认配置 */
export type IRPathMarkDefault = ZodInput<typeof PathMarkDefaultSchema>;

/** 通用图元默认样式配置 */
export type IRStyleDefaults = ZodInput<ZodObject<typeof styleDefaultsBaseShape>> & {
  /** 由目标组件校验和合并的稀疏视觉覆写 */
  [compositeKey: CompositeDefaultKey]: JsonObject;
};
