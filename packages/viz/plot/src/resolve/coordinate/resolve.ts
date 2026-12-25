import {
  assertFieldOrders,
  BuiltinDataScale,
  createDataView,
  isBuiltinDataScale,
  resolveCategoryDomain,
} from '@retikz/data';
import type { BoundsInsets, NumericRange } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateFrame,
  CoordinateGuideCapability,
  CoordinateRolePolicy,
  PositionScale,
  PositionScaleContinuity,
  TickSet,
} from '../../contract';
import {
  getIntervalExtentBound,
  getPositionForRole,
  isScaleOperationOf,
  PositionScaleContinuity as ContinuityEnum,
  readCoordinateScaleNames,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotMark,
  IRPlotMarkDomainPadding,
  IRPlotScaleOperation,
} from '../../schemas';
import { PlotDomainPaddingKind, PlotGuide, PlotMark } from '../../schemas';
import type { DimensionRole } from '../../shared';
import { assertUniqueAxisPlacement } from '../guide';
import type { MarkDataView } from '../mark';
import { collectMarkPositionInputs } from '../mark';
import type { DomainPaddingScale, PointPaddingResolution, RebuildablePositionScale } from '../scale';
import {
  assertBaselineScaleCompatible,
  assertScaleFieldCompatible,
  createDomainPaddingScale,
  derivePositionScale,
  markDomainPaddingOf,
  parseScaleScalar,
  resolveBuiltinPositionOperation,
  resolvePointPadding,
  resolvePositionMapping,
  resolvePositionScale,
  resolvePositionScaleContinuity,
  resolvePositionScalePolicy,
} from '../scale';
import { assertValidGuideDimensions, resolveCoordinateAxes, resolveCoordinateAxisInputs } from './axis';
import { createCoordinateProjectionBinding } from './projection';
import { createRoleDataAccess } from './role-data';
import type { CoordinateFrameResolution, CoordinateResolveContext } from './types';

type RoleDataAccess = ReturnType<typeof createRoleDataAccess>;

type CoordinateResolveRuntime = {
  readonly node: IRPlot;
  readonly context: CoordinateResolveContext;
  readonly coordinateOperation: IRPlotCoordinateOperation;
  readonly parsedCoordinateOperation: IRPlotCoordinateOperation;
  readonly coordinateDefinition: AnyCoordinateDefinition;
  readonly roles: ReadonlyArray<DimensionRole>;
  readonly rolePolicies: Partial<Record<DimensionRole, CoordinateRolePolicy>>;
  readonly scaleByName: ReadonlyMap<string, IRPlotScaleOperation>;
  readonly coordinateScaleNames: Partial<Record<DimensionRole, string>>;
  readonly markDataViews: Array<MarkDataView>;
  readonly roleAccess: RoleDataAccess;
  readonly automaticPadding: Map<string, PointPaddingResolution>;
  readonly resolvedScaleCache: Map<string, IRPlotScaleOperation>;
  readonly roleByScale: WeakMap<IRPlotScaleOperation, DimensionRole>;
  readonly valuesIdentityByArray: WeakMap<Array<unknown>, string>;
  readonly builtScales: WeakMap<IRPlotScaleOperation, Map<string, RebuildablePositionScale>>;
  readonly paddedScales: Map<string, RebuildablePositionScale>;
  readonly mappingsByRole: Map<string, DomainPaddingScale>;
  readonly paddingFrameRef: { current?: CoordinateFrame };
};

/** 校验内置 mark 的位置编码与属性键是否属于当前坐标系角色，未识别角色直接报错 */
const assertKnownPositionEncodingRoles = (
  coordinateType: string,
  roles: ReadonlyArray<DimensionRole>,
  marks: ReadonlyArray<IRPlotMark>,
): void => {
  const roleSet = new Set<string>(roles);

  for (const mark of marks) {
    const encoding = Object.assign({}, ...collectMarkPositionInputs(mark));
    const boundRoles = mark.type === PlotMark.Interval ? Object.keys(mark.encodings?.bounds ?? {}) : [];

    for (const key of new Set([...Object.keys(encoding ?? {}), ...boundRoles])) {
      if (!roleSet.has(key)) {
        throw new RetikzPlotError(
          `plot: ${coordinateType} coordinate system does not support encoding role "${key}" on ${mark.type} marks (valid roles: ${roles.join(', ')})`,
        );
      }
    }
  }
};

/** 按坐标系必填角色集校验每个位置图元的编码；区间图元声明显式 `[from, to]` 边界时豁免对应角色 */
const assertRequiredPositionChannels = (
  coordinateType: string,
  roles: ReadonlyArray<DimensionRole>,
  marks: ReadonlyArray<IRPlotMark>,
): void => {
  for (const mark of marks) {
    // interval：未声明显式 `[from, to]` 边界的角色须提供 `encodings.position[channel]`
    if (mark.type === PlotMark.Interval) {
      for (const channel of roles) {
        if (getIntervalExtentBound(mark, channel) !== undefined) continue;
        if (getPositionForRole(mark, channel) === undefined) {
          throw new RetikzPlotError(
            `plot: ${coordinateType} coordinate system requires the "${channel}" position channel on ${mark.type} marks, but it is missing`,
          );
        }
      }
      continue;
    }

    for (const encoding of collectMarkPositionInputs(mark)) {
      for (const channel of roles) {
        if (encoding[channel] === undefined) {
          throw new RetikzPlotError('Coordinate ' + coordinateType + ' requires position role ' + channel);
        }
      }
    }
  }
};

const markDataViewsForRole = (runtime: CoordinateResolveRuntime, role: DimensionRole): Array<MarkDataView> =>
  runtime.context.roleMarkDataViews?.[role] ?? runtime.markDataViews;

const includeBaselineForRole = (runtime: CoordinateResolveRuntime, role: DimensionRole): boolean =>
  runtime.rolePolicies[role]?.includePathBaseline === true;

const collectTrackedValues = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  includeBaseline: boolean,
): Array<unknown> => {
  const values = runtime.roleAccess.collectValues(role, includeBaseline);
  runtime.valuesIdentityByArray.set(values, `${role}|${includeBaseline ? 1 : 0}`);
  return values;
};

const requirePaddingFrame = (runtime: CoordinateResolveRuntime): CoordinateFrame => {
  if (runtime.paddingFrameRef.current === undefined) {
    throw new RetikzPlotError(
      `plot: coordinate "${runtime.coordinateOperation.type}" sampled domainPadding before its frame was resolved`,
    );
  }

  return runtime.paddingFrameRef.current;
};

/** 解析角色比例尺：显式绑定时查表并校验该角色全部字段类型；省略时按字段类型派生，混类型时报错 */
const resolveScaleForRole = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  scaleName: string | undefined,
  values: Array<unknown>,
): IRPlotScaleOperation => {
  const { node, context, scaleByName, roleAccess } = runtime;
  const { scales: scaleRegistry, fieldOrders: fieldOrderRegistry } = context.registries;
  const types = roleAccess.roleFieldTypes(role);

  // 解析该 role 有效 order 并检查顺序冲突，无论 scale 显式与否都先校验
  const order = roleAccess.resolveRoleOrder(role);
  let definition: IRPlotScaleOperation;
  if (scaleName !== undefined) {
    const found = scaleByName.get(scaleName);
    if (!found) throw new RetikzPlotError(`plot: coordinate.${role} references unknown scale "${scaleName}"`);
    if (node.data.model !== undefined) {
      for (const type of types) {
        assertScaleFieldCompatible(role, found.type, type, scaleName, {
          registry: scaleRegistry,
          positionScalePolicies: context.positionScalePolicies,
        });
      }
    }

    definition = found;
  } else {
    const distinct = [...new Set(types)];
    if (distinct.length > 1) {
      throw new RetikzPlotError(
        `plot: coordinate.${role} omitted but its bound fields have mixed types [${distinct.join(', ')}]; declare an explicit scale`,
      );
    }

    definition = derivePositionScale(distinct[0], `__${role}`);
  }

  // order 注入：仅当字段有非默认 order 且该 scale 是内置 band/point 且 domain 未显式给（显式 domain 优先、压过 order）
  if (
    order !== undefined &&
    isScaleOperationOf(definition, isBuiltinDataScale) &&
    (definition.type === BuiltinDataScale.Band || definition.type === BuiltinDataScale.Point) &&
    definition.domain === undefined
  ) {
    return { ...definition, domain: resolveCategoryDomain(values, order, fieldOrderRegistry) };
  }

  return definition;
};

/** 结合自动点留白推导解析角色比例尺配置，并按值来源缓存 */
const resolveScaleWithPadding = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  scaleName: string | undefined,
  values: Array<unknown>,
  valuesIdentity?: string,
): IRPlotScaleOperation => {
  const cacheKey = valuesIdentity === undefined ? undefined : `${role}|${scaleName ?? ''}|${valuesIdentity}`;
  if (cacheKey !== undefined) {
    const cached = runtime.resolvedScaleCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  if (!runtime.roles.includes(role)) {
    throw new RetikzPlotError(
      `plot: ${runtime.coordinateOperation.type} coordinate system does not support encoding role "${role}" (valid roles: ${runtime.roles.join(', ')})`,
    );
  }

  const operation = resolveScaleForRole(runtime, role, scaleName, values);
  const cacheAndReturn = (result: IRPlotScaleOperation): IRPlotScaleOperation => {
    if (cacheKey !== undefined) runtime.resolvedScaleCache.set(cacheKey, result);
    return result;
  };

  const explicit = 'domainPadding' in operation ? operation.domainPadding : undefined;
  if (
    typeof explicit === 'number' ||
    (explicit !== undefined &&
      (explicit.kind === PlotDomainPaddingKind.Ratio ||
        explicit.kind === PlotDomainPaddingKind.Mark ||
        (explicit.lower !== undefined && explicit.upper !== undefined)))
  ) {
    return cacheAndReturn(operation);
  }

  const rawRange = 'range' in operation ? operation.range : undefined;
  const rolePolicy = runtime.rolePolicies[role];
  const baseIncreasing =
    Array.isArray(rawRange) && typeof rawRange[0] === 'number' && typeof rawRange[1] === 'number'
      ? rawRange[1] >= rawRange[0]
      : (rolePolicy?.rangeDirection ?? 'increasing') !== 'decreasing';
  const increasing = operation.reverse === true ? !baseIncreasing : baseIncreasing;
  const scaleRegistry = runtime.context.registries.scales;

  const automatic = resolvePointPadding(
    markDataViewsForRole(runtime, role),
    runtime.node.scales,
    {
      screenAxis: rolePolicy?.screenAxis,
      increasing,
      continuous:
        resolvePositionScaleContinuity(operation, {
          registry: scaleRegistry,
          positionScalePolicies: runtime.context.positionScalePolicies,
        }) === 'continuous',
    },
    runtime.context.markPadding?.maximumRadiusOf,
  );
  runtime.automaticPadding.set(role, automatic);

  const scalePolicy = resolvePositionScalePolicy(operation.type, {
    positionScalePolicies: runtime.context.positionScalePolicies,
  });
  const supportsMarkPadding = runtime.coordinateDefinition.domainPadding?.roles.includes(role) === true;
  if (
    automatic.points.length > 0 ||
    ((automatic.minimum.lower > 0 || automatic.minimum.upper > 0) && supportsMarkPadding && scalePolicy !== undefined)
  ) {
    return cacheAndReturn({
      ...operation,
      domainPadding: {
        kind: 'mark',
        marks: [],
        ...(explicit?.lower === undefined ? {} : { lower: explicit.lower }),
        ...(explicit?.upper === undefined ? {} : { upper: explicit.upper }),
      },
    });
  }

  if (rolePolicy?.screenAxis === undefined || (automatic.minimum.lower === 0 && automatic.minimum.upper === 0)) {
    return cacheAndReturn(operation);
  }

  return cacheAndReturn({
    ...operation,
    domainPadding: {
      kind: 'range',
      lower: explicit?.lower ?? automatic.minimum.lower,
      upper: explicit?.upper ?? automatic.minimum.upper,
    },
  });
};

const resolveScaleForDefinitionRole = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  scaleName: string | undefined,
  values: Array<unknown>,
): IRPlotScaleOperation => {
  // 同一 Source 尺度可用于多个角色，各角色拥有独立的输出方向和范围
  const operation = {
    ...resolveScaleWithPadding(runtime, role, scaleName, values, runtime.valuesIdentityByArray.get(values)),
  };
  runtime.roleByScale.set(operation, role);
  return operation;
};

/** 为启用了 mark domainPadding 的坐标系初始化全部角色的归一化与留白映射 */
const initializeDomainPaddingMappings = (
  runtime: CoordinateResolveRuntime,
  paddedRoles: ReadonlySet<DimensionRole>,
  valuesByRole: Readonly<Partial<Record<DimensionRole, Array<unknown>>>>,
  scaleOperationsByRole: Readonly<Partial<Record<DimensionRole, IRPlotScaleOperation>>>,
): void => {
  if (paddedRoles.size === 0) return;

  const { context, coordinateOperation, coordinateDefinition, roles, mappingsByRole } = runtime;
  const { markPadding } = context;
  const scaleRegistry = context.registries.scales;

  if (markPadding === undefined || coordinateDefinition.domainPadding === undefined) {
    throw new RetikzPlotError(`coordinate "${coordinateOperation.type}" has no mark domainPadding capability`);
  }

  for (const role of paddedRoles) {
    if (!coordinateDefinition.domainPadding.roles.includes(role)) {
      throw new RetikzPlotError(`coordinate role "${role}" does not support mark domainPadding`);
    }
  }

  for (const role of roles) {
    const values = valuesByRole[role] ?? [];
    const operation = scaleOperationsByRole[role];
    if (operation === undefined) continue;
    const positionPolicy = resolvePositionScalePolicy(operation.type, {
      positionScalePolicies: context.positionScalePolicies,
    });
    if (positionPolicy === undefined) {
      throw new RetikzPlotError(`scale "${operation.name}" does not support mark domainPadding`);
    }

    const group = markPadding.groupOf(operation.name, role, markDataViewsForRole(runtime, role));
    if (paddedRoles.has(role)) {
      mappingsByRole.set(
        role,
        markPadding.mappingOf(group, () => {
          const effective = resolveBuiltinPositionOperation({ ...operation, domainPadding: undefined }, values, [0, 1]);
          return createDomainPaddingScale(
            resolvePositionMapping(effective, values, [0, 1], {
              registry: scaleRegistry,
              positionScalePolicies: context.positionScalePolicies,
            }),
            operation.name,
            positionPolicy,
            operation.reverse,
          );
        }),
      );
      continue;
    }

    // 非留白角色只需归一化样本以判定边界有效性，不要求实现留白所需的逆映射能力
    const effective = resolveBuiltinPositionOperation({ ...operation, domainPadding: undefined }, values, [0, 1]);
    const resolvedMapping = resolvePositionMapping(effective, values, [0, 1], {
      registry: scaleRegistry,
      positionScalePolicies: context.positionScalePolicies,
    });
    const normalizedMapping = resolvedMapping.rebuild?.({ range: [0, 1], clamp: false }) ?? resolvedMapping;
    const [r0, r1] = normalizedMapping.range;
    const normalize = (value: unknown): number => {
      const mapped = normalizedMapping.map(parseScaleScalar(value));
      if (typeof mapped !== 'number' || !Number.isFinite(mapped)) return NaN;
      if (typeof r0 === 'number' && typeof r1 === 'number' && r1 !== r0) return (mapped - r0) / (r1 - r0);
      return mapped;
    };
    mappingsByRole.set(role, {
      normalize,
      createScale: () => {
        throw new RetikzPlotError(`coordinate role "${role}" does not support mark domainPadding`);
      },
    });
  }
};

/** 惰性采集单个角色在已解坐标帧上的 mark domainPadding 约束样本 */
const collectPaddingConstraints = (
  runtime: CoordinateResolveRuntime,
  operation: IRPlotScaleOperation,
  role: DimensionRole,
  padding: IRPlotMarkDomainPadding,
  mapping: DomainPaddingScale,
) => {
  const { context, coordinateOperation, coordinateDefinition, roles, mappingsByRole } = runtime;
  const paddingContext = context.markPadding!;
  const paddingFrame = requirePaddingFrame(runtime);
  const roleIndex = roles.indexOf(role);
  const localViews = context.paddingMarkDataViews ?? runtime.markDataViews;
  const automatic = runtime.automaticPadding.get(role);
  const group = paddingContext.groupOf(operation.name, role, markDataViewsForRole(runtime, role));

  const constraints = [];
  const clearance = {
    lower: (typeof padding.clearance === 'object' ? padding.clearance.lower : padding.clearance) ?? 0,
    upper: (typeof padding.clearance === 'object' ? padding.clearance.upper : padding.clearance) ?? 0,
  };

  const participants =
    automatic === undefined
      ? padding.marks.map(id => ({ id, participant: undefined }))
      : automatic.points.map(participant => ({ id: participant.view.mark.id, participant }));

  for (const { id, participant } of participants) {
    const view =
      participant === undefined
        ? localViews.find(candidate => candidate.mark.id === id)
        : localViews.find(candidate => candidate.markIndex === participant.view.markIndex);
    if (view === undefined) {
      // 共享域可引用其它消费视图的图元；由该图元所在视图提交其实际 range 约束
      if (
        participant !== undefined ||
        markDataViewsForRole(runtime, role).some(candidate => candidate.mark.id === id)
      ) {
        continue;
      }

      throw new RetikzPlotError(
        `scale "${operation.name}" references unknown padding mark "${id}" or a mark that does not consume this scale`,
      );
    }

    const placed = paddingContext.placedTargetsOf(view, paddingFrame);
    const targetClearance = participant?.clearance ?? clearance;
    const currentRange = paddingFrame.roleScales?.[role]?.range();

    for (const target of paddingContext.targetsOf(view, roles)) {
      const positions = roles.map(
        (targetRole, index) => mappingsByRole.get(targetRole)?.normalize(target.values[index]) ?? NaN,
      );
      if (positions.some(position => !Number.isFinite(position) || position < 0 || position > 1)) continue;

      const placedTarget = target.key === undefined ? undefined : placed?.targetFor(target.key);
      if (placed !== undefined && placedTarget === undefined) {
        throw new RetikzPlotError(`mark "${id}" padding target must identify its placement target`);
      }

      const effectiveMapped = placedTarget?.mappedRoles ?? paddingFrame.mapRoles?.(target.values);
      if (coordinateDefinition.domainPadding?.measure !== undefined && effectiveMapped == null) {
        throw new RetikzPlotError(
          `coordinate "${coordinateOperation.type}" requires mapped roles for domainPadding measurement`,
        );
      }

      if (
        placedTarget !== undefined &&
        placedTarget.position !== null &&
        effectiveMapped !== undefined &&
        effectiveMapped !== null
      ) {
        const expected = paddingFrame.projectMappedRoles?.(effectiveMapped);
        if (
          expected !== undefined &&
          expected !== null &&
          (Math.abs(expected[0] - placedTarget.position[0]) > 1e-9 ||
            Math.abs(expected[1] - placedTarget.position[1]) > 1e-9)
        ) {
          throw new RetikzPlotError(`mark "${id}" screen placement cannot be measured in role space`);
        }
      }

      const radius = target.extent[roleIndex];
      const [lowerScreenExtent, upperScreenExtent] = ((): readonly [number, number] => {
        if (target.screenOffset === undefined) return [radius, radius];
        const [dx, dy] = target.screenOffset;
        const unitNormal =
          effectiveMapped == null ? null : (paddingFrame.adjustmentBoundary?.unitNormal(role, effectiveMapped) ?? null);
        if (unitNormal === null) {
          const isotropic = radius + Math.hypot(dx, dy);
          return [isotropic, isotropic];
        }
        const rangeIncreasing = currentRange === undefined ? true : currentRange[1] >= currentRange[0];
        const upperNormalX = rangeIncreasing ? unitNormal[0] : -unitNormal[0];
        const upperNormalY = rangeIncreasing ? unitNormal[1] : -unitNormal[1];
        const projected = dx * upperNormalX + dy * upperNormalY;
        return [Math.max(0, radius - projected), Math.max(0, radius + projected)];
      })();

      const measured =
        effectiveMapped != null && coordinateDefinition.domainPadding?.measure !== undefined
          ? coordinateDefinition.domainPadding.measure({
              frame: paddingFrame,
              role,
              mappedRoles: effectiveMapped,
              extent: 0,
              clearance: {
                lower: lowerScreenExtent + targetClearance.lower,
                upper: upperScreenExtent + targetClearance.upper,
              },
            })
          : {
              lower: lowerScreenExtent + targetClearance.lower,
              upper: upperScreenExtent + targetClearance.upper,
            };
      if (measured === null) continue;
      if (
        !Number.isFinite(measured.lower) ||
        !Number.isFinite(measured.upper) ||
        measured.lower < 0 ||
        measured.upper < 0
      ) {
        throw new RetikzPlotError(`coordinate "${coordinateOperation.type}" returned invalid domainPadding extents`);
      }

      const position =
        placedTarget?.mappedRoles != null && currentRange !== undefined
          ? paddingContext.positionOf(group, placedTarget.mappedRoles[roleIndex], mapping, currentRange)
          : positions[roleIndex];
      constraints.push({
        value: target.values[roleIndex],
        position,
        ...(placedTarget?.mappedRoles == null ? {} : { actual: placedTarget.mappedRoles[roleIndex] }),
        lower: measured.lower - clearance.lower,
        upper: measured.upper - clearance.upper,
      });
    }
  }

  return constraints;
};

const hasExplicitNumericRange = (
  operation: IRPlotScaleOperation,
): operation is IRPlotScaleOperation & { range: [number, number] } =>
  'range' in operation &&
  Array.isArray(operation.range) &&
  operation.range.length === 2 &&
  operation.range.every(value => typeof value === 'number' && Number.isFinite(value));

const hasExplicitContinuousRange = (operation: IRPlotScaleOperation, continuity: PositionScaleContinuity): boolean =>
  continuity === ContinuityEnum.Continuous && hasExplicitNumericRange(operation);

/** 构造不可变位置比例尺；跨收敛轮次复用基底定义并通过 `withRange` 派生新实例，绝不原地修改旧实例 */
const buildPaddedPositionScale = (
  runtime: CoordinateResolveRuntime,
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  range: NumericRange,
): RebuildablePositionScale => {
  const { context, roleByScale, valuesIdentityByArray, builtScales, paddedScales, mappingsByRole, automaticPadding } =
    runtime;
  const role = roleByScale.get(operation);
  const explicitRange = hasExplicitNumericRange(operation);
  const padding = markDomainPaddingOf(operation);
  if (padding === undefined) {
    const valuesIdentity = valuesIdentityByArray.get(values);
    if (valuesIdentity !== undefined) {
      let byIdentity = builtScales.get(operation);
      const cached = byIdentity?.get(valuesIdentity);
      if (cached !== undefined) {
        return explicitRange ? cached : cached.withRange([range[0], range[1]]);
      }

      const created = resolvePositionScale(operation, values, range, {
        registry: context.registries.scales,
        positionScalePolicies: context.positionScalePolicies,
      });
      if (byIdentity === undefined) {
        byIdentity = new Map();
        builtScales.set(operation, byIdentity);
      }
      byIdentity.set(valuesIdentity, created);
      return created;
    }

    return resolvePositionScale(operation, values, range, {
      registry: context.registries.scales,
      positionScalePolicies: context.positionScalePolicies,
    });
  }

  const existing = role === undefined ? undefined : paddedScales.get(role);
  if (existing !== undefined) {
    return explicitRange ? existing : existing.withRange([range[0], range[1]]);
  }

  const mapping = role === undefined ? undefined : mappingsByRole.get(role);
  const { markPadding } = context;
  if (role === undefined || mapping === undefined || markPadding === undefined) {
    throw new RetikzPlotError(`scale "${operation.name}" has no padding role`);
  }

  const automatic = automaticPadding.get(role);
  const group = markPadding.groupOf(operation.name, role, markDataViewsForRole(runtime, role));
  const scale = markPadding.scaleOf(
    { groupKey: group, scopeKey: context.domainPaddingScope ?? 'root' },
    padding,
    () => collectPaddingConstraints(runtime, operation, role, padding, mapping),
    {
      mapping,
      initialRange: explicitRange ? operation.range : range,
      reverse: operation.reverse,
      minimum: automatic?.minimum,
      participants: automatic?.points.map(({ view }) => view.mark),
    },
  );
  paddedScales.set(role, scale);

  return scale;
};

/** 查找当前 coordinate operation 对应的 definition，并集中报告未注册坐标系 */
export const requireCoordinateDefinition = (
  operation: IRPlotCoordinateOperation,
  registry: ReadonlyMap<string, AnyCoordinateDefinition>,
): AnyCoordinateDefinition => {
  const definition = registry.get(operation.type);
  if (definition === undefined) {
    throw new RetikzPlotError(
      `plot: coordinate type "${operation.type}" is not registered; pass a CoordinateDefinition via options.definitions.coordinates`,
    );
  }

  return definition;
};

/** 按坐标系薄契约执行两段编排（`layout -> createFrame -> guides`），产出不可变纯空间坐标帧与独立投影绑定 */
export const resolveCoordinateFrame = (
  source: IRPlot,
  context: CoordinateResolveContext,
): CoordinateFrameResolution => {
  const {
    rows,
    model,
    width,
    height,
    fontSize,
    labelGap,
    margin,
    layoutReserve,
    plotAreaOverride,
    roleRangeOverrides,
    guideRoleRanges,
    registries,
    markDataViews: providedMarkDataViews,
    coordinate,
    legendReserve,
    textMeasurer,
    resolveGuideTicks: customResolveGuideTicks,
    sampleVisibleGuideTicks: customSampleVisibleGuideTicks,
  } = context;
  const {
    coordinates: coordinateRegistry,
    scales: scaleRegistry,
    marks: markRegistry,
    fieldOrders: fieldOrderRegistry,
  } = registries;

  const rootDataView = createDataView(rows, model);
  const markDataViews =
    providedMarkDataViews ?? source.marks.map((mark, markIndex) => ({ markIndex, mark, dataView: rootDataView }));
  assertFieldOrders(model, fieldOrderRegistry);
  for (const entry of markDataViews) assertFieldOrders(entry.dataView.model, fieldOrderRegistry);

  const coordinateOperation = coordinate ?? source.coordinate;
  if (coordinateOperation === undefined) {
    throw new RetikzPlotError('plot: default coordinate view is not registered');
  }

  const coordinateDefinition = requireCoordinateDefinition(coordinateOperation, coordinateRegistry);
  const roles = coordinateDefinition.roles;
  const axisGuides = (source.guides ?? []).filter((guide): guide is IRPlotAxisGuide => guide.type === PlotGuide.Axis);
  const scaleByName = new Map(source.scales.map(scale => [scale.name, scale] as const));

  // 建 frame 前校验：guide 维度与唯一位置校验，以及 mark 必填位置角色校验
  assertValidGuideDimensions(coordinateOperation.type, roles, axisGuides);
  assertKnownPositionEncodingRoles(coordinateOperation.type, roles, source.marks);
  assertRequiredPositionChannels(coordinateOperation.type, roles, source.marks);

  const parsedCoordinateOperation = coordinateDefinition.schema.parse(coordinateOperation) as IRPlotCoordinateOperation;
  const axisRoleName = coordinateDefinition.guides?.axisRoleName;
  if (axisGuides.length > 0) {
    assertUniqueAxisPlacement(
      axisGuides,
      axisRoleName === undefined ? undefined : dimension => axisRoleName(dimension as DimensionRole),
    );
  }

  const rolePolicies: Partial<Record<DimensionRole, CoordinateRolePolicy>> =
    typeof coordinateDefinition.rolePolicies === 'function'
      ? coordinateDefinition.rolePolicies(parsedCoordinateOperation as never)
      : (coordinateDefinition.rolePolicies ?? {});
  const coordinateScaleNames = readCoordinateScaleNames(coordinateDefinition, parsedCoordinateOperation);
  const isExplicitDiscreteScale = (role: DimensionRole): boolean | undefined => {
    const scaleName = coordinateScaleNames[role];
    if (scaleName === undefined) return undefined;
    const found = scaleByName.get(scaleName);
    if (found === undefined) return undefined;
    return (
      resolvePositionScaleContinuity(found, {
        registry: scaleRegistry,
        positionScalePolicies: context.positionScalePolicies,
      }) === 'discrete'
    );
  };

  const roleAccess = createRoleDataAccess(
    source,
    rows,
    markRegistry,
    role => context.roleMarkDataViews?.[role] ?? markDataViews,
    isExplicitDiscreteScale,
  );

  const runtime: CoordinateResolveRuntime = {
    node: source,
    context,
    coordinateOperation,
    parsedCoordinateOperation,
    coordinateDefinition,
    roles,
    rolePolicies,
    scaleByName,
    coordinateScaleNames,
    markDataViews,
    roleAccess,
    automaticPadding: new Map(),
    resolvedScaleCache: new Map(),
    roleByScale: new WeakMap(),
    valuesIdentityByArray: new WeakMap(),
    builtScales: new WeakMap(),
    paddedScales: new Map(),
    mappingsByRole: new Map(),
    paddingFrameRef: {},
  };

  // 按角色策略一次性准备数据值、比例尺操作与连续性，并校验基线比例尺兼容性
  const valuesByRole: Partial<Record<DimensionRole, Array<unknown>>> = {};
  const scaleOpsByRole: Partial<Record<DimensionRole, IRPlotScaleOperation>> = {};
  const continuitiesByRole: Partial<Record<DimensionRole, PositionScaleContinuity>> = {};
  const paddedRoles = new Set<DimensionRole>();

  for (const role of roles) {
    const includeBaseline = includeBaselineForRole(runtime, role);
    const values = collectTrackedValues(runtime, role, includeBaseline);
    const scaleOp = resolveScaleForDefinitionRole(runtime, role, coordinateScaleNames[role], values);
    const continuity = resolvePositionScaleContinuity(scaleOp, {
      registry: scaleRegistry,
      positionScalePolicies: context.positionScalePolicies,
    });
    if (includeBaseline) {
      assertBaselineScaleCompatible(scaleOp.type, source.marks, {
        registry: scaleRegistry,
        positionScalePolicies: context.positionScalePolicies,
      });
    }
    valuesByRole[role] = values;
    scaleOpsByRole[role] = scaleOp;
    continuitiesByRole[role] = continuity;
    if (markDomainPaddingOf(scaleOp) !== undefined) paddedRoles.add(role);
  }

  initializeDomainPaddingMappings(runtime, paddedRoles, valuesByRole, scaleOpsByRole);

  const axisTicksByRole: Partial<Record<DimensionRole, TickSet>> = {};
  for (const role of roles) {
    const ticks = roleAccess.collectAxisTicks(role);
    if (ticks !== undefined) axisTicksByRole[role] = ticks;
  }

  const configuredMaxPasses = coordinateDefinition.maxAxisReservePasses;
  if (configuredMaxPasses !== undefined && (!Number.isInteger(configuredMaxPasses) || configuredMaxPasses < 1)) {
    throw new RetikzPlotError(
      `plot: coordinate "${coordinateOperation.type}" maxAxisReservePasses must be a positive integer (got ${String(configuredMaxPasses)})`,
    );
  }
  const canRefineReserve =
    plotAreaOverride === undefined && axisGuides.length > 0 && coordinateDefinition.refineAxisReserve !== undefined;
  const maxPasses = canRefineReserve ? (configuredMaxPasses ?? 3) : 1;
  const projection = createCoordinateProjectionBinding(coordinateDefinition);

  const declaredInitialRanges = coordinateDefinition.initialRanges?.(parsedCoordinateOperation as never, {
    width,
    height,
  });
  const defaultInitialRangeFor = (role: DimensionRole): NumericRange => {
    if (roles.length === 1) return [0, Math.max(width, height)];
    const policy = rolePolicies[role];
    if (policy?.screenAxis === 'y') return policy.rangeDirection === 'decreasing' ? [height, 0] : [0, height];
    if (policy?.screenAxis === 'x') return policy.rangeDirection === 'decreasing' ? [width, 0] : [0, width];
    return [0, Math.max(width, height)];
  };

  const axisTickOptions = {
    ...(customResolveGuideTicks !== undefined ? { resolveTicks: customResolveGuideTicks } : {}),
    ...(customSampleVisibleGuideTicks !== undefined ? { sampleTicks: customSampleVisibleGuideTicks } : {}),
  };

  const baseReserve: BoundsInsets = {
    top: (layoutReserve?.top ?? 0) + (legendReserve?.top ?? 0),
    right: (layoutReserve?.right ?? 0) + (legendReserve?.right ?? 0),
    bottom: (layoutReserve?.bottom ?? 0) + (legendReserve?.bottom ?? 0),
    left: (layoutReserve?.left ?? 0) + (legendReserve?.left ?? 0),
  };
  let guideReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  for (let pass = 0; ; pass += 1) {
    const reserve: BoundsInsets = {
      top: baseReserve.top + guideReserve.top,
      right: baseReserve.right + guideReserve.right,
      bottom: baseReserve.bottom + guideReserve.bottom,
      left: baseReserve.left + guideReserve.left,
    };

    // 第一段：预建未延迟角色的不可变比例尺（显式声明非空 initialRange 时提前应用 roleRangeOverrides 以供极坐标角向标签布局使用）
    const provisionalBaseScales: Partial<Record<DimensionRole, RebuildablePositionScale>> = {};
    const provisionalDisplayScales: Partial<Record<DimensionRole, PositionScale>> = {};
    const provisionalRoles: Partial<
      Record<DimensionRole, Readonly<{ continuity: PositionScaleContinuity; scale: PositionScale }>>
    > = {};

    for (const role of roles) {
      const hasDeclaredRange = declaredInitialRanges !== undefined && Object.hasOwn(declaredInitialRanges, role);
      const declaredRange = hasDeclaredRange ? declaredInitialRanges[role] : undefined;
      if (declaredRange === null) continue;

      const initialRange = declaredRange ?? defaultInitialRangeFor(role);
      const baseScale = buildPaddedPositionScale(runtime, scaleOpsByRole[role]!, valuesByRole[role]!, initialRange);
      provisionalBaseScales[role] = baseScale;
      const override = hasDeclaredRange ? roleRangeOverrides?.[role] : undefined;
      const displayScale = override !== undefined ? baseScale.withRange(override) : baseScale;
      provisionalDisplayScales[role] = displayScale;
      provisionalRoles[role] = { continuity: continuitiesByRole[role]!, scale: displayScale };
    }

    const preLayoutAxes =
      axisGuides.length === 0
        ? []
        : resolveCoordinateAxisInputs(provisionalDisplayScales, axisGuides, axisTicksByRole, axisTickOptions);

    const layout = coordinateDefinition.layout(parsedCoordinateOperation as never, {
      size: { width, height },
      fontSize,
      ...(margin !== undefined ? { margin } : {}),
      reserve,
      ...(plotAreaOverride !== undefined ? { plotAreaOverride } : {}),
      roles: provisionalRoles,
      axes: preLayoutAxes,
      textMeasurer,
    });

    // 第二段：基于 layout.ranges 构建不可变逻辑比例尺，记录 logicalRanges，再叠加 roleRangeOverrides 构建最终比例尺
    const logicalRanges: Partial<Record<DimensionRole, NumericRange>> = {};
    const finalScales: Partial<Record<DimensionRole, PositionScale>> = {};

    for (const role of roles) {
      const scaleOp = scaleOpsByRole[role]!;
      const continuity = continuitiesByRole[role]!;
      const layoutRange = layout.ranges[role];
      const baseScale = provisionalBaseScales[role];
      const keepExplicitRange = hasExplicitContinuousRange(scaleOp, continuity);

      let logicalScale: RebuildablePositionScale;
      if (baseScale !== undefined) {
        logicalScale = !keepExplicitRange && layoutRange !== undefined ? baseScale.withRange(layoutRange) : baseScale;
      } else {
        logicalScale = buildPaddedPositionScale(
          runtime,
          scaleOp,
          valuesByRole[role]!,
          layoutRange ?? defaultInitialRangeFor(role),
        );
      }

      logicalRanges[role] = logicalScale.range();
      const rangeOverride = roleRangeOverrides?.[role];
      finalScales[role] = rangeOverride !== undefined ? logicalScale.withRange(rangeOverride) : logicalScale;
    }

    const finalAxes =
      axisGuides.length === 0
        ? []
        : resolveCoordinateAxisInputs(finalScales, axisGuides, axisTicksByRole, axisTickOptions);

    const frame = coordinateDefinition.createFrame(parsedCoordinateOperation as never, layout as never, {
      plotArea: layout.plotArea,
      scales: finalScales,
      logicalRanges,
      continuities: continuitiesByRole,
      axes: finalAxes,
      collectedAxisTicksByRole: axisTicksByRole,
    });

    if (frame.type !== coordinateOperation.type) {
      throw new RetikzPlotError(
        `plot: coordinate definition "${coordinateOperation.type}" returned frame type "${frame.type}"; frame type must match the registered coordinate type`,
      );
    }

    if (frame.roles.length !== roles.length || frame.roles.some((role, index) => role !== roles[index])) {
      throw new RetikzPlotError(
        `plot: coordinate definition "${coordinateOperation.type}" returned frame roles [${frame.roles.join(', ')}]; frame roles must match definition roles [${roles.join(', ')}]`,
      );
    }

    const guidesDef = coordinateDefinition.guides;
    const guides: CoordinateGuideCapability | undefined =
      guidesDef === undefined
        ? undefined
        : {
            ...(guidesDef.axisRoleName !== undefined ? { axisRoleName: guidesDef.axisRoleName } : {}),
            ...(guidesDef.layoutAxes !== undefined
              ? {
                  layoutAxes: axisContext =>
                    guidesDef.layoutAxes!(parsedCoordinateOperation as never, frame, layout as never, axisContext),
                }
              : {}),
            ...(guidesDef.projectGridLine !== undefined
              ? {
                  projectGridLine:
                    guidesDef.projectGridLine === null
                      ? null
                      : gridContext =>
                          guidesDef.projectGridLine!(parsedCoordinateOperation as never, frame, layout as never, {
                            ...gridContext,
                            logicalRanges,
                          }),
                }
              : {}),
          };

    runtime.paddingFrameRef.current = frame;
    const axisLayouts =
      axisGuides.length === 0
        ? []
        : resolveCoordinateAxes(frame, guides, {
            axes: finalAxes,
            logicalRanges,
            fontSize,
            ...(labelGap !== undefined ? { labelGap } : {}),
            textMeasurer,
            ...(guideRoleRanges !== undefined ? { roleRanges: guideRoleRanges } : {}),
          });

    const finalize = (): CoordinateFrameResolution => ({
      frame,
      plotArea: layout.plotArea,
      logicalRanges,
      ...(guides !== undefined ? { guides } : {}),
      projection,
      axisLayouts,
      axisTicksByRole,
    });

    if (pass + 1 >= maxPasses || coordinateDefinition.refineAxisReserve === undefined) {
      return finalize();
    }

    const delta = coordinateDefinition.refineAxisReserve(parsedCoordinateOperation as never, {
      frame,
      plotArea: layout.plotArea,
      guides: axisGuides,
      axisLayouts,
      width,
      height,
    });
    if (delta === null) return finalize();

    guideReserve = {
      top: guideReserve.top + delta.top,
      right: guideReserve.right + delta.right,
      bottom: guideReserve.bottom + delta.bottom,
      left: guideReserve.left + delta.left,
    };
  }
};
