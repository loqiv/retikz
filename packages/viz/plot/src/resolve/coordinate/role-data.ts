import type { DataRecord, IRDataFieldDefinition } from '@retikz/data';
import { BuiltinCategoryOrderMode, FieldMeasurementType, readFieldPath } from '@retikz/data';

import type { DimensionRole, TickSet } from '../../contract';
import {
  intervalExtentBoundOf,
  intervalGroupFieldOf,
  markPositionInputs,
  positionField,
  positionForRole,
  positionValue,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import { pathStackBaselineFieldOf } from '../../providers';
import type { IRPlot, IRPlotIntervalMark, IRPlotMark } from '../../schemas';
import { PathClosureKind, PathMarkKind, PlotMark } from '../../schemas';
import type { MarkDataView } from '../mark';
import { isSingleMark } from '../mark';

/** 判断图元是否参与位置通道的值域推断 */
const contributesToDomain = (mark: IRPlotMark): boolean => mark.contributeToDomain !== false;

/** 判断区间图元在指定坐标角色上是否配置了非 `edge` 的显式区间居中刻度标签 */
const intervalHasExtentAxisTicks = (mark: IRPlotIntervalMark, role: DimensionRole): boolean => {
  const extent = intervalExtentBoundOf(mark, role);
  if (extent === undefined || 'edge' in extent.from || 'edge' in extent.to) return false;
  return positionForRole(mark, role) !== undefined;
};

/** 判断一组图元在指定角色上是否会触发显式区间居中刻度（供网格快路与 `collectAxisTicks` 共用同一判定） */
export const hasCustomExtentAxisTicksForRole = (marks: ReadonlyArray<IRPlotMark>, role: DimensionRole): boolean => {
  const hasRegularRoleTicks = marks.some(mark => {
    if (positionForRole(mark, role) === undefined) return false;
    return !(mark.type === PlotMark.Interval && intervalExtentBoundOf(mark, role) !== undefined);
  });
  if (hasRegularRoleTicks) return false;

  return marks.some(mark => mark.type === PlotMark.Interval && intervalHasExtentAxisTicks(mark, role));
};

/** 将显式 `[from, to]` 区间图元在指定角色上的居中刻度直接追加到输出数组，避免大数据集展开复制与栈溢出 */
const appendIntervalExtentAxisTicks = (
  mark: IRPlotIntervalMark,
  role: DimensionRole,
  inputs: ReadonlyArray<DataRecord | undefined>,
  values: TickSet['values'],
  labels: TickSet['labels'],
): void => {
  const extent = intervalExtentBoundOf(mark, role);
  if (extent === undefined || 'edge' in extent.from || 'edge' in extent.to) return;

  const channel = positionForRole(mark, role);
  if (channel === undefined) return;

  for (const row of inputs) {
    const start = positionValue(extent.from, row);
    const end = positionValue(extent.to, row);
    if (typeof start !== 'number' || !Number.isFinite(start) || typeof end !== 'number' || !Number.isFinite(end)) {
      continue;
    }

    const center = (start + end) / 2;
    if (!Number.isFinite(center)) continue;

    values.push(center);
    const label = positionValue(channel, row);
    labels.push(label === null || label === undefined ? '' : String(label));
  }
};

/** 从当前角色的数据视图读取域、刻度与字段顺序；不依赖几何布局轮次 */
export const createRoleDataAccess = (
  node: IRPlot,
  rows: Array<DataRecord>,
  markRegistry: Readonly<Record<PlotMark, AnyMarkDefinition>>,
  markDataViewsForRole: (role: DimensionRole) => Array<MarkDataView>,
  isExplicitDiscreteScale: (role: DimensionRole) => boolean | undefined,
) => {
  const valuesCache = new Map<string, Array<unknown>>();
  const fieldTypesCache = new Map<DimensionRole, Array<FieldMeasurementType>>();
  const roleOrderCache = new Map<DimensionRole, NonNullable<IRDataFieldDefinition['order']> | undefined>();

  // 某角色（跨所有 mark）绑定字段的全部类型——多 mark 共用一角色时须校验 / 派生全部，不能只看首个
  const roleFieldTypes = (role: DimensionRole): Array<FieldMeasurementType> => {
    const cached = fieldTypesCache.get(role);
    if (cached !== undefined) return cached;

    const types: Array<FieldMeasurementType> = [];

    for (const { mark, dataView } of markDataViewsForRole(role)) {
      if (!contributesToDomain(mark)) continue;
      for (const position of markPositionInputs(mark)) {
        const input = position[role];
        const field = positionField(input);
        if (field !== undefined) {
          const type = dataView.model.find(definition => definition.name === field)?.type;
          if (type !== undefined) types.push(type);
        } else {
          const value = positionValue(input);
          if (value !== undefined) types.push(typeof value === 'string' ? 'categorical' : 'continuous');
        }
      }
    }

    fieldTypesCache.set(role, types);
    return types;
  };

  // 判断指定角色是否解析为离散比例尺（用于确定单值 interval 走 band 还是带基线 0 的 span）
  const isRoleDiscrete = (role: DimensionRole): boolean => {
    const explicit = isExplicitDiscreteScale(role);
    if (explicit !== undefined) return explicit;
    const types = roleFieldTypes(role);
    return types.length > 0 && types.every(type => type === FieldMeasurementType.Categorical);
  };

  // 单值连续 interval（非显式 [from, to]、非分组 band、非离散轴）需把基线 0 纳入连续域
  const intervalContributesBaseline = (mark: IRPlotIntervalMark, role: DimensionRole): boolean =>
    intervalExtentBoundOf(mark, role) === undefined &&
    intervalGroupFieldOf(mark, role) === undefined &&
    !isRoleDiscrete(role);

  // 收集指定角色下所有图元的通道原始值（不预过滤）：
  // 连续比例尺内部过滤为有限数求极值，分类比例尺按数据出现顺序去重推断定义域
  // 角色决定通道来源（如笛卡尔为 x/y，极坐标为 angle/radius）
  const collectValues = (
    role: DimensionRole,
    axis: 'primary' | 'secondary' | undefined,
    includeBaseline: boolean,
  ): Array<unknown> => {
    const cacheKey = `${role}|${axis ?? ''}|${includeBaseline ? 1 : 0}`;
    const cached = valuesCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const out: Array<unknown> = [];
    const sourceViews = markDataViewsForRole(role);

    for (const { mark, dataView } of sourceViews) {
      if (!contributesToDomain(mark)) continue;
      const inputs: Array<DataRecord | undefined> = isSingleMark(mark, { registry: markRegistry })
        ? [undefined]
        : dataView.rows;
      if (inputs.length === 0) continue;

      for (const position of markPositionInputs(mark)) {
        const input = position[role];
        if (input === undefined || 'edge' in input) continue;
        if ('value' in input) {
          out.push(input.value);
          continue;
        }
        for (const row of inputs) {
          if (row === undefined) throw new RetikzPlotError('Field position requires a row instance');
          out.push(readFieldPath(row, input.field));
        }
      }
    }

    // 值轴从基线起始：单值连续区间图元按实际角色纳入 0（同时覆盖共享角色视图与自定义坐标系）
    if (
      sourceViews.some(
        ({ mark }) =>
          contributesToDomain(mark) && mark.type === PlotMark.Interval && intervalContributesBaseline(mark, role),
      )
    ) {
      out.push(0);
    }

    if (includeBaseline) {
      for (const mark of node.marks) {
        if (contributesToDomain(mark) && mark.type === PlotMark.Path) {
          const stackBaselineField = pathStackBaselineFieldOf(mark);
          if (stackBaselineField !== undefined) {
            const markRows = sourceViews.find(view => view.mark === mark)?.dataView.rows ?? rows;
            for (const row of markRows) out.push(readFieldPath(row, stackBaselineField));
          } else if (
            mark.properties?.kind !== PathMarkKind.Ribbon &&
            mark.properties?.closure?.kind === PathClosureKind.Baseline
          ) {
            out.push(mark.properties.closure.baseline ?? 0);
          }
        }
      }
    }

    valuesCache.set(cacheKey, out);
    return out;
  };

  const collectAxisTicks = (role: DimensionRole): TickSet | undefined => {
    const sourceViews = markDataViewsForRole(role);
    const hasRegularRoleTicks = sourceViews.some(({ mark }) => {
      if (positionForRole(mark, role) === undefined) return false;
      return !(mark.type === PlotMark.Interval && intervalExtentBoundOf(mark, role) !== undefined);
    });
    if (hasRegularRoleTicks) return undefined;

    const values: TickSet['values'] = [];
    const labels: TickSet['labels'] = [];

    for (const { mark, dataView } of sourceViews) {
      if (mark.type !== PlotMark.Interval) continue;
      const inputs: Array<DataRecord | undefined> = isSingleMark(mark, { registry: markRegistry })
        ? [undefined]
        : dataView.rows;
      appendIntervalExtentAxisTicks(mark, role, inputs, values, labels);
    }

    return values.length > 0 ? { values, labels } : undefined;
  };

  const isSameRoleOrder = (
    left: NonNullable<IRDataFieldDefinition['order']>,
    right: NonNullable<IRDataFieldDefinition['order']>,
  ): boolean => {
    if (typeof left === 'string' || typeof right === 'string') return left === right;
    return left.length === right.length && left.every((value, index) => value === right[index]);
  };

  // 解析某角色的有效排序并检查绑定字段之间的顺序冲突：
  // 收集该角色各绑定字段的非默认 order（非 'appearance'），多于 1 个不同排序时报错，恰好 1 个时返回，否则返回 undefined
  const resolveRoleOrder = (role: DimensionRole): NonNullable<IRDataFieldDefinition['order']> | undefined => {
    if (roleOrderCache.has(role)) return roleOrderCache.get(role);

    const found: Array<NonNullable<IRDataFieldDefinition['order']>> = [];

    for (const { mark, dataView } of markDataViewsForRole(role)) {
      if (!contributesToDomain(mark)) continue;
      for (const position of markPositionInputs(mark)) {
        const field = positionField(position[role]);
        if (field === undefined) continue;
        const order = dataView.model.find(definition => definition.name === field)?.order;
        if (order !== undefined && order !== BuiltinCategoryOrderMode.Appearance) found.push(order);
      }
    }

    if (found.length === 0) {
      roleOrderCache.set(role, undefined);
      return undefined;
    }

    if (found.some(order => !isSameRoleOrder(order, found[0]))) {
      throw new RetikzPlotError(
        `plot: coordinate.${role} binds fields with conflicting orders; give the scale an explicit domain`,
      );
    }

    roleOrderCache.set(role, found[0]);
    return found[0];
  };

  return { collectValues, collectAxisTicks, roleFieldTypes, resolveRoleOrder };
};
