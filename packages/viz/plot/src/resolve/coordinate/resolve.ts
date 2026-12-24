import type { IRScope } from '@retikz/core';
import { assertFieldOrders, BuiltinDataScale, createDataView, resolveCategoryDomain } from '@retikz/data';
import type { BoundsInsets } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateFrame,
  DimensionRole,
  DomainPaddingScale,
  PositionScale,
  TickSet,
} from '../../contract';
import {
  collectMarkPositionInputs,
  createProjectionValidator,
  getIntervalExtentBound,
  getPositionForRole,
  isBuiltinScaleOperation,
  isDimensionRole,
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
import { PlotGuide, PlotMark } from '../../schemas';
import type { MarkDataView } from '../mark';
import type { PointPaddingResolution } from '../scale';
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
  readonly scaleByName: ReadonlyMap<string, IRPlotScaleOperation>;
  readonly coordinateScaleNames: Partial<Record<DimensionRole, string>>;
  readonly markDataViews: Array<MarkDataView>;
  readonly roleAccess: RoleDataAccess;
  readonly automaticPadding: Map<string, PointPaddingResolution>;
  readonly resolvedScaleCache: Map<string, IRPlotScaleOperation>;
  readonly roleByScale: WeakMap<IRPlotScaleOperation, DimensionRole>;
  readonly valuesIdentityByArray: WeakMap<Array<unknown>, string>;
  readonly builtScales: WeakMap<IRPlotScaleOperation, Map<string, PositionScale>>;
  readonly paddedScales: Map<string, PositionScale>;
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

/** 按坐标系合法角色集校验每根 axis guide 的 dimension，非法维度直接报错 */
export const assertValidGuideDimensions = (
  coordinateType: string,
  roles: ReadonlyArray<DimensionRole>,
  axisGuides: ReadonlyArray<IRPlotAxisGuide>,
): void => {
  for (const guide of axisGuides) {
    if (!isDimensionRole(guide.dimension) || !roles.includes(guide.dimension)) {
      throw new RetikzPlotError(
        `plot: ${coordinateType} coordinate system does not support axis dimension "${guide.dimension}" (valid dimensions: ${roles.join(', ')})`,
      );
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

const roleAxisFor = (role: DimensionRole): 'primary' | 'secondary' | undefined =>
  role === 'x' ? 'primary' : role === 'y' ? 'secondary' : undefined;

const markDataViewsForRole = (runtime: CoordinateResolveRuntime, role: DimensionRole): Array<MarkDataView> =>
  runtime.context.roleMarkDataViews?.[role] ?? runtime.markDataViews;

const collectTrackedValues = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  axis: 'primary' | 'secondary' | undefined,
  includeBaseline: boolean,
): Array<unknown> => {
  const values = runtime.roleAccess.collectValues(role, axis, includeBaseline);
  runtime.valuesIdentityByArray.set(values, `${role}|${axis ?? ''}|${includeBaseline ? 1 : 0}`);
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
    isBuiltinScaleOperation(definition) &&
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
      (explicit.kind === 'ratio' ||
        explicit.kind === 'mark' ||
        (explicit.lower !== undefined && explicit.upper !== undefined)))
  ) {
    return cacheAndReturn(operation);
  }

  const rawRange = 'range' in operation ? operation.range : undefined;
  const cartesian =
    runtime.coordinateOperation.type === 'cartesian2D' || runtime.coordinateOperation.type === 'cartesian1D';
  const baseIncreasing =
    Array.isArray(rawRange) && typeof rawRange[0] === 'number' && typeof rawRange[1] === 'number'
      ? rawRange[1] >= rawRange[0]
      : !(cartesian && role === 'y');
  const increasing = operation.reverse === true ? !baseIncreasing : baseIncreasing;
  const scaleRegistry = runtime.context.registries.scales;

  const automatic = resolvePointPadding(
    markDataViewsForRole(runtime, role),
    runtime.node.scales,
    role,
    {
      cartesian,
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
  if (
    automatic.points.length > 0 ||
    ((automatic.minimum.lower > 0 || automatic.minimum.upper > 0) &&
      runtime.coordinateDefinition.domainPadding?.roles.includes(role) &&
      scalePolicy !== undefined)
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

  if (automatic.minimum.lower === 0 && automatic.minimum.upper === 0) return cacheAndReturn(operation);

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
): void => {
  if (paddedRoles.size === 0) return;

  const { context, coordinateOperation, coordinateDefinition, roles, coordinateScaleNames, mappingsByRole } = runtime;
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
    const values = collectTrackedValues(runtime, role, roleAxisFor(role), role === 'y');
    const scaleName = coordinateScaleNames[role];
    const operation = resolveScaleForDefinitionRole(
      runtime,
      role,
      typeof scaleName === 'string' ? scaleName : undefined,
      values,
    );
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
    const placedByKey = new Map(placed?.targets.map(target => [target.key, target]));
    const targetClearance = participant?.clearance ?? clearance;

    for (const target of paddingContext.targetsOf(view, roles)) {
      const positions = roles.map(
        (targetRole, index) => mappingsByRole.get(targetRole)?.normalize(target.values[index]) ?? NaN,
      );
      if (positions.some(position => !Number.isFinite(position) || position < 0 || position > 1)) continue;

      const mapped = paddingFrame.mapRoles?.(target.values);
      const placedTarget = target.key === undefined ? undefined : placedByKey.get(target.key);
      if (placed !== undefined && placedTarget === undefined) {
        throw new RetikzPlotError(`mark "${id}" padding target must identify its placement target`);
      }

      const effectiveMapped = placedTarget?.mappedRoles ?? mapped;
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

      const currentRange = paddingFrame.roleScales?.[role]?.range();
      const radius = target.extent[roleIndex];
      const [lowerScreenExtent, upperScreenExtent] = ((): readonly [number, number] => {
        if (target.screenOffset === undefined) return [radius, radius];
        const [dx, dy] = target.screenOffset;
        const unitNormal =
          effectiveMapped == null ? null : (paddingFrame.placementBoundary?.unitNormal(role, effectiveMapped) ?? null);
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

/** 构造位置比例尺；跨收敛轮次缓存已解析比例尺并在无显式 range 时还原临时 range，避免重扫数据或沿用上轮收窄范围 */
const buildPaddedPositionScale = (
  runtime: CoordinateResolveRuntime,
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  range: readonly [number, number],
): PositionScale => {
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
        if (!explicitRange) cached.setRange([range[0], range[1]]);
        return cached;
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
    if (!explicitRange) existing.setRange([range[0], range[1]]);
    return existing;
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
      initialRange: hasExplicitNumericRange(operation) ? operation.range : range,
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

/** 按坐标系解析出 mark 与 guide 共用的投影帧及下沉 guide 层，确保 mark 下沉与 locator 投影一致 */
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
    guideRoleRangeOverrides,
    provenance,
    registries,
    lowerCoordinateAxis,
    markDataViews: providedMarkDataViews,
    coordinate,
    legendReserve,
    textMeasurer,
    resolveGuideTicks,
    sampleVisibleGuideTicks,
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

  // 建 frame 前校验：guide 维度按坐标系合法集校验，并检查 mark 必填位置角色
  assertValidGuideDimensions(coordinateOperation.type, roles, axisGuides);
  assertKnownPositionEncodingRoles(coordinateOperation.type, roles, source.marks);
  assertRequiredPositionChannels(coordinateOperation.type, roles, source.marks);

  const parsedCoordinateOperation = coordinateDefinition.schema.parse(coordinateOperation) as IRPlotCoordinateOperation;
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

  const paddedRoles = new Set(
    roles.filter(role => {
      const values = collectTrackedValues(runtime, role, roleAxisFor(role), role === 'y');
      const scale = resolveScaleForDefinitionRole(runtime, role, coordinateScaleNames[role], values);
      return markDomainPaddingOf(scale) !== undefined;
    }),
  );
  initializeDomainPaddingMappings(runtime, paddedRoles);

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
  const cellSchema = coordinateDefinition.projectionSchemas?.cell;
  const segmentSchema = coordinateDefinition.projectionSchemas?.segment;

  let guideReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  let previousOverflow: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  // 图例预留按位置在对应边让出带宽，外层仅在坐标系声明了 refineAxisReserve 时做轴溢出收敛
  for (let pass = 0; ; pass += 1) {
    const resolution = coordinateDefinition.resolve(parsedCoordinateOperation as never, {
      width,
      height,
      fontSize,
      ...(margin !== undefined ? { margin } : {}),
      ...(layoutReserve !== undefined ? { layoutReserve } : {}),
      legendReserve: legendReserve ?? {},
      guideReserve,
      textMeasurer,
      ...(plotAreaOverride !== undefined ? { plotAreaOverride } : {}),
      ...(roleRangeOverrides !== undefined ? { roleRangeOverrides } : {}),
      collectRoleValues: (role, options) =>
        collectTrackedValues(runtime, role, undefined, options?.includeBaseline ?? false),
      collectPositionValues: (role, options) =>
        collectTrackedValues(runtime, role, options?.axis, options?.includeBaseline ?? false),
      collectAxisTicks: role => axisTicksByRole[role],
      resolveGuideTicks,
      sampleVisibleGuideTicks,
      resolveScaleForRole: (role, scaleName, values) => resolveScaleForDefinitionRole(runtime, role, scaleName, values),
      resolvePositionScaleContinuity: operation =>
        resolvePositionScaleContinuity(operation, {
          registry: scaleRegistry,
          positionScalePolicies: context.positionScalePolicies,
        }),
      buildPositionScale: (operation, values, range) => buildPaddedPositionScale(runtime, operation, values, range),
      assertBaselineScaleCompatible: (scaleType, marks) =>
        assertBaselineScaleCompatible(scaleType, marks, {
          registry: scaleRegistry,
          positionScalePolicies: context.positionScalePolicies,
        }),
      axisGuides,
      rows,
      marks: source.marks,
    });

    if (resolution.frame.type !== coordinateOperation.type) {
      throw new RetikzPlotError(
        `plot: coordinate definition "${coordinateOperation.type}" returned frame type "${resolution.frame.type}"; frame type must match the registered coordinate type`,
      );
    }

    if (
      resolution.frame.roles.length !== roles.length ||
      resolution.frame.roles.some((role, index) => role !== roles[index])
    ) {
      throw new RetikzPlotError(
        `plot: coordinate definition "${coordinateOperation.type}" returned frame roles [${resolution.frame.roles.join(', ')}]; frame roles must match definition roles [${roles.join(', ')}]`,
      );
    }

    const needsFrameAugmentation =
      (cellSchema !== undefined && resolution.frame.validateCellProjection === undefined) ||
      (segmentSchema !== undefined && resolution.frame.validateSegmentProjection === undefined) ||
      (coordinateDefinition.cellProjectionChannels !== undefined &&
        resolution.frame.cellProjectionChannels === undefined);
    const frame: CoordinateFrame = needsFrameAugmentation
      ? {
          ...resolution.frame,
          ...(cellSchema !== undefined && resolution.frame.validateCellProjection === undefined
            ? { validateCellProjection: createProjectionValidator(cellSchema, coordinateDefinition.type, 'cell') }
            : {}),
          ...(segmentSchema !== undefined && resolution.frame.validateSegmentProjection === undefined
            ? {
                validateSegmentProjection: createProjectionValidator(
                  segmentSchema,
                  coordinateDefinition.type,
                  'segment',
                ),
              }
            : {}),
          ...(coordinateDefinition.cellProjectionChannels !== undefined &&
          resolution.frame.cellProjectionChannels === undefined
            ? { cellProjectionChannels: coordinateDefinition.cellProjectionChannels }
            : {}),
        }
      : resolution.frame;

    runtime.paddingFrameRef.current = frame;
    const axisLayerSlots =
      axisGuides.length === 0
        ? []
        : lowerCoordinateAxis(frame, {
            guides: axisGuides,
            fontSize,
            ...(labelGap !== undefined ? { labelGap } : {}),
            textMeasurer,
            axisTicksByRole,
            ...(guideRoleRangeOverrides !== undefined ? { guideRoleRangeOverrides } : {}),
            ...(provenance !== undefined ? { provenance } : {}),
          });

    const finalize = (): CoordinateFrameResolution => ({
      frame,
      axisLayers: axisLayerSlots.filter((layer): layer is IRScope => layer !== null),
      axisLayerSlots,
      axisTicksByRole,
      plotArea: resolution.plotArea,
    });

    if (pass + 1 >= maxPasses || coordinateDefinition.refineAxisReserve === undefined) {
      return finalize();
    }

    const step = coordinateDefinition.refineAxisReserve(parsedCoordinateOperation as never, {
      frame,
      plotArea: resolution.plotArea,
      guides: axisGuides,
      axisLayers: axisLayerSlots,
      width,
      height,
      fontSize,
      textMeasurer,
      pass,
      previousOverflow,
      axisTicksByRole,
      resolveGuideTicks,
      sampleVisibleGuideTicks,
    });
    if (step === null) return finalize();

    guideReserve = {
      top: guideReserve.top + step.delta.top,
      right: guideReserve.right + step.delta.right,
      bottom: guideReserve.bottom + step.delta.bottom,
      left: guideReserve.left + step.delta.left,
    };
    previousOverflow = step.overflow ?? step.delta;
  }
};
