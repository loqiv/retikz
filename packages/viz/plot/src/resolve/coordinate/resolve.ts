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
  PositionScale,
  TickSet,
} from '../../contract';
import {
  coordinateRoleNames,
  getIntervalExtentBound,
  getPositionForRole,
  isScaleOperationOf,
  PositionScaleContinuity,
  readCoordinateScaleNames,
} from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { addMarginReserve } from '../../geometry';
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
import { isDimensionRole } from '../../shared';
import { assertUniqueAxisPlacement } from '../guide';
import type { MarkDataView } from '../mark';
import { collectMarkPositionInputs } from '../mark';
import type { DomainPaddingScale, PointPaddingResolution } from '../scale';
import {
  assertBaselineScaleCompatible,
  assertScaleFieldCompatible,
  createDomainPaddingScale,
  derivePositionScale,
  markDomainPaddingOf,
  parseScaleScalar,
  rebuildPositionScale,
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
  readonly coordinateDefinition: AnyCoordinateDefinition;
  readonly roles: ReadonlyArray<DimensionRole>;
  readonly scaleByName: ReadonlyMap<string, IRPlotScaleOperation>;
  readonly markDataViews: Array<MarkDataView>;
  readonly roleAccess: RoleDataAccess;
  readonly automaticPadding: Map<string, PointPaddingResolution>;
  readonly builtScales: Map<DimensionRole, PositionScale>;
  readonly paddedScales: Map<DimensionRole, PositionScale>;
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
          {
            code: RetikzPlotErrorCode.UnsupportedRole,
            details: { role: key, available: [...roles], providerKey: coordinateType },
          },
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
            {
              code: RetikzPlotErrorCode.MissingRequiredRole,
              details: { role: channel, available: [...roles], providerKey: coordinateType },
            },
          );
        }
      }
      continue;
    }

    for (const encoding of collectMarkPositionInputs(mark)) {
      for (const channel of roles) {
        if (encoding[channel] === undefined) {
          throw new RetikzPlotError('Coordinate ' + coordinateType + ' requires position role ' + channel, {
            code: RetikzPlotErrorCode.MissingRequiredRole,
            details: { role: channel, available: [...roles], providerKey: coordinateType },
          });
        }
      }
    }
  }
};

const markDataViewsForRole = (runtime: CoordinateResolveRuntime, role: DimensionRole): Array<MarkDataView> =>
  runtime.context.roleMarkDataViews?.[role] ?? runtime.markDataViews;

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
    if (!found) {
      const available = [...scaleByName.keys()].sort();
      throw new RetikzPlotError(`plot: coordinate.${role} references unknown scale "${scaleName}"`, {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: { role, scaleName, providerKey: scaleName, available },
      });
    }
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
        {
          code: RetikzPlotErrorCode.IncompatibleFieldType,
          details: { role, received: distinct },
        },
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

/** 结合自动点留白推导解析角色比例尺配置 */
const resolveScaleWithPadding = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  scaleName: string | undefined,
  values: Array<unknown>,
): IRPlotScaleOperation => {
  if (!runtime.roles.includes(role)) {
    throw new RetikzPlotError(
      `plot: ${runtime.coordinateOperation.type} coordinate system does not support encoding role "${role}" (valid roles: ${runtime.roles.join(', ')})`,
      {
        code: RetikzPlotErrorCode.UnsupportedRole,
        details: { role, available: [...runtime.roles], providerKey: runtime.coordinateOperation.type },
      },
    );
  }

  const operation = resolveScaleForRole(runtime, role, scaleName, values);

  const explicit = 'domainPadding' in operation ? operation.domainPadding : undefined;
  if (
    typeof explicit === 'number' ||
    (explicit !== undefined &&
      (explicit.kind === PlotDomainPaddingKind.Ratio ||
        explicit.kind === PlotDomainPaddingKind.Mark ||
        (explicit.lower !== undefined && explicit.upper !== undefined)))
  ) {
    return operation;
  }

  const rawRange = 'range' in operation ? operation.range : undefined;
  const screenAxis = runtime.coordinateDefinition.domainPadding?.screenAxes?.[role];
  const baseIncreasing =
    Array.isArray(rawRange) && typeof rawRange[0] === 'number' && typeof rawRange[1] === 'number'
      ? rawRange[1] >= rawRange[0]
      : screenAxis !== 'y';
  const increasing = operation.reverse === true ? !baseIncreasing : baseIncreasing;
  const scaleRegistry = runtime.context.registries.scales;

  const automatic = resolvePointPadding(
    markDataViewsForRole(runtime, role),
    runtime.node.scales,
    {
      screenAxis,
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
    return {
      ...operation,
      domainPadding: {
        kind: 'mark',
        marks: [],
        ...(explicit?.lower === undefined ? {} : { lower: explicit.lower }),
        ...(explicit?.upper === undefined ? {} : { upper: explicit.upper }),
      },
    };
  }

  if (screenAxis === undefined || (automatic.minimum.lower === 0 && automatic.minimum.upper === 0)) {
    return operation;
  }

  return {
    ...operation,
    domainPadding: {
      kind: 'range',
      lower: explicit?.lower ?? automatic.minimum.lower,
      upper: explicit?.upper ?? automatic.minimum.upper,
    },
  };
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
            resolvePositionMapping(effective, values, [0, 1], scaleRegistry),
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
    const resolvedMapping = resolvePositionMapping(effective, values, [0, 1], scaleRegistry);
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
  scaleName: string,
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
  const group = paddingContext.groupOf(scaleName, role, markDataViewsForRole(runtime, role));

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
        `scale "${scaleName}" references unknown padding mark "${id}" or a mark that does not consume this scale`,
      );
    }

    const placed = paddingContext.placedTargetsOf(view, paddingFrame, {
      width: context.width,
      height: context.height,
    });
    const targetClearance = participant?.clearance ?? clearance;
    const currentRange = paddingFrame.roles[role]?.scale?.range();

    for (const target of paddingContext.targetsOf(view, roles)) {
      const positions = roles.map(
        (targetRole, index) => mappingsByRole.get(targetRole)?.normalize(target.values[index]) ?? NaN,
      );
      if (positions.some(position => !Number.isFinite(position) || position < 0 || position > 1)) continue;

      const placedTarget = target.key === undefined ? undefined : placed?.targetFor(target.key);
      if (placed !== undefined && placedTarget === undefined) {
        throw new RetikzPlotError(`mark "${id}" padding target must identify its placement target`);
      }

      const effectiveMapped = placedTarget?.mappedValues ?? paddingFrame.mapRoles(target.values);
      if (coordinateDefinition.domainPadding?.measure !== undefined && effectiveMapped == null) {
        throw new RetikzPlotError(
          `coordinate "${coordinateOperation.type}" requires mapped values for domainPadding measurement`,
        );
      }

      if (placedTarget !== undefined && placedTarget.position !== null && effectiveMapped !== null) {
        const expected = paddingFrame.projectPoint(effectiveMapped);
        if (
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
          effectiveMapped == null ? null : (paddingFrame.roles[role]?.boundaryNormalAt?.(effectiveMapped) ?? null);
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
              mappedValues: effectiveMapped,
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
        placedTarget?.mappedValues != null && currentRange !== undefined
          ? paddingContext.positionOf(group, placedTarget.mappedValues[roleIndex], mapping, currentRange)
          : positions[roleIndex];
      constraints.push({
        value: target.values[roleIndex],
        position,
        ...(placedTarget?.mappedValues == null ? {} : { actual: placedTarget.mappedValues[roleIndex] }),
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

/** 构造不可变位置比例尺；跨收敛轮次复用基底定义并通过内部 `rebuildPositionScale` 派生新实例，绝不原地修改旧实例 */
const buildPaddedPositionScale = (
  runtime: CoordinateResolveRuntime,
  role: DimensionRole,
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  range: NumericRange,
): PositionScale => {
  const { context, builtScales, paddedScales, mappingsByRole, automaticPadding } = runtime;
  const explicitRange = hasExplicitNumericRange(operation);
  const padding = markDomainPaddingOf(operation);
  if (padding === undefined) {
    const cached = builtScales.get(role);
    if (cached !== undefined) {
      return explicitRange ? cached : rebuildPositionScale(cached, [range[0], range[1]]);
    }

    const created = resolvePositionScale(operation, values, range, {
      registry: context.registries.scales,
      positionScalePolicies: context.positionScalePolicies,
    });
    builtScales.set(role, created);
    return created;
  }

  const existing = paddedScales.get(role);
  if (existing !== undefined) {
    return explicitRange ? existing : rebuildPositionScale(existing, [range[0], range[1]]);
  }

  const mapping = mappingsByRole.get(role);
  const { markPadding } = context;
  if (mapping === undefined || markPadding === undefined) {
    throw new RetikzPlotError(`scale "${operation.name}" has no padding role`);
  }

  const automatic = automaticPadding.get(role);
  const group = markPadding.groupOf(operation.name, role, markDataViewsForRole(runtime, role));
  const scale = markPadding.scaleOf(
    { groupKey: group, scopeKey: context.domainPaddingScope ?? 'root' },
    padding,
    () => collectPaddingConstraints(runtime, operation.name, role, padding, mapping),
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
    const available = [...registry.keys()].sort();
    throw new RetikzPlotError(
      `plot: coordinate type "${operation.type}" is not registered; pass a CoordinateDefinition via options.definitions.coordinates (available: ${available.join(', ')})`,
      {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: { providerKey: operation.type, available },
      },
    );
  }

  return definition;
};

/** 经对应 `CoordinateDefinition.schema.parse` 归一化后读取各角色绑定的比例尺名称（确保自定义 schema 默认值在全部消费阶段保持一致） */
export const readParsedCoordinateScaleNames = (
  operation: IRPlotCoordinateOperation,
  registry: ReadonlyMap<string, AnyCoordinateDefinition>,
): Partial<Record<DimensionRole, string>> => {
  const definition = requireCoordinateDefinition(operation, registry);
  const parsed = definition.schema.parse(operation) as IRPlotCoordinateOperation;
  return readCoordinateScaleNames(definition, parsed);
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
    plotAreaOverride,
    roleRangeOverrides,
    guideRoleRanges,
    registries,
    markDataViews: providedMarkDataViews,
    coordinate,
    legendReserve,
    textMeasurer,
  } = context;
  const { coordinates: coordinateRegistry, scales: scaleRegistry, fieldOrders: fieldOrderRegistry } = registries;

  const rootDataView = createDataView(rows, model);
  const markDataViews =
    providedMarkDataViews ?? source.marks.map((mark, markIndex) => ({ markIndex, mark, dataView: rootDataView }));
  assertFieldOrders(model, fieldOrderRegistry);
  for (const entry of markDataViews) assertFieldOrders(entry.dataView.model, fieldOrderRegistry);

  const coordinateOperation = coordinate ?? ('coordinate' in source ? source.coordinate : undefined);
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
      axisRoleName === undefined
        ? undefined
        : dimension => (isDimensionRole(dimension) ? axisRoleName(dimension) : dimension),
    );
  }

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
    source.marks,
    rows,
    role => context.roleMarkDataViews?.[role] ?? markDataViews,
    isExplicitDiscreteScale,
  );

  const runtime: CoordinateResolveRuntime = {
    node: source,
    context,
    coordinateOperation,
    coordinateDefinition,
    roles,
    scaleByName,
    markDataViews,
    roleAccess,
    automaticPadding: new Map(),
    builtScales: new Map(),
    paddedScales: new Map(),
    mappingsByRole: new Map(),
    paddingFrameRef: {},
  };

  // 按角色拓扑一次性准备数据值、比例尺操作与连续性，并对次角色校验路径基线与比例尺兼容性
  const valuesByRole: Partial<Record<DimensionRole, Array<unknown>>> = {};
  const scaleOpsByRole: Partial<Record<DimensionRole, IRPlotScaleOperation>> = {};
  const continuitiesByRole: Partial<Record<DimensionRole, PositionScaleContinuity>> = {};
  const paddedRoles = new Set<DimensionRole>();

  for (const role of roles) {
    const includeBaseline = role === roles[1];
    const values = runtime.roleAccess.collectValues(role, includeBaseline);
    const scaleOp = resolveScaleWithPadding(runtime, role, coordinateScaleNames[role], values);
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
    const screenAxis = coordinateDefinition.domainPadding?.screenAxes?.[role];
    if (screenAxis === 'y') return [height, 0];
    if (screenAxis === 'x') return [0, width];
    if (role === 'x') return [0, width];
    if (role === 'y') return [height, 0];
    return [0, Math.max(width, height)];
  };

  const baseReserve = addMarginReserve(legendReserve, undefined);
  let guideReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  for (let pass = 0; ; pass += 1) {
    const reserve = addMarginReserve(baseReserve, guideReserve);

    // 第一段：预建未延迟角色的不可变比例尺（显式声明非空 initialRange 时提前应用 roleRangeOverrides 以供极坐标角向标签布局使用）
    const provisionalBaseScales: Partial<Record<DimensionRole, PositionScale>> = {};
    const provisionalDisplayScales: Partial<Record<DimensionRole, PositionScale>> = {};
    const provisionalRoles: Partial<
      Record<DimensionRole, Readonly<{ continuity: PositionScaleContinuity; scale: PositionScale }>>
    > = {};

    for (const role of roles) {
      const declaredRange =
        declaredInitialRanges !== undefined && Object.hasOwn(declaredInitialRanges, role)
          ? declaredInitialRanges[role]
          : undefined;
      if (declaredRange === null) continue;

      const hasExplicitInitialRange = declaredRange !== undefined;
      const initialRange = declaredRange ?? defaultInitialRangeFor(role);
      const baseScale = buildPaddedPositionScale(
        runtime,
        role,
        scaleOpsByRole[role]!,
        valuesByRole[role]!,
        initialRange,
      );
      provisionalBaseScales[role] = baseScale;
      const override = hasExplicitInitialRange ? roleRangeOverrides?.[role] : undefined;
      const displayScale = override !== undefined ? rebuildPositionScale(baseScale, override) : baseScale;
      provisionalDisplayScales[role] = displayScale;
      provisionalRoles[role] = { continuity: continuitiesByRole[role]!, scale: displayScale };
    }

    const preLayoutAxes =
      axisGuides.length === 0 ? [] : resolveCoordinateAxisInputs(provisionalDisplayScales, axisGuides, axisTicksByRole);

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
      const keepExplicitRange = continuity === PositionScaleContinuity.Continuous && hasExplicitNumericRange(scaleOp);

      let logicalScale: PositionScale;
      if (baseScale !== undefined) {
        logicalScale =
          !keepExplicitRange && layoutRange !== undefined ? rebuildPositionScale(baseScale, layoutRange) : baseScale;
      } else {
        logicalScale = buildPaddedPositionScale(
          runtime,
          role,
          scaleOp,
          valuesByRole[role]!,
          layoutRange ?? defaultInitialRangeFor(role),
        );
      }

      logicalRanges[role] = logicalScale.range();
      const rangeOverride = roleRangeOverrides?.[role];
      finalScales[role] =
        rangeOverride !== undefined ? rebuildPositionScale(logicalScale, rangeOverride) : logicalScale;
    }

    const finalAxes =
      axisGuides.length === 0 ? [] : resolveCoordinateAxisInputs(finalScales, axisGuides, axisTicksByRole);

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
        {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: { providerKey: coordinateOperation.type, expected: coordinateOperation.type, received: frame.type },
        },
      );
    }

    const rawRoles: unknown = frame.roles;
    let rolesValid = rawRoles !== null && typeof rawRoles === 'object' && !Array.isArray(rawRoles);
    if (rolesValid) {
      const rolesRecord = rawRoles as Readonly<Record<string, unknown>>;
      let definedCount = 0;
      for (const key in rolesRecord) {
        if (!Object.hasOwn(rolesRecord, key)) continue;
        const entry = rolesRecord[key];
        if (entry === undefined) continue;
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
          rolesValid = false;
          break;
        }
        definedCount += 1;
      }
      if (rolesValid) {
        const frameRoles = coordinateRoleNames(frame.roles);
        if (definedCount !== roles.length || frameRoles.length !== roles.length) {
          rolesValid = false;
        } else {
          for (const role of roles) {
            if (rolesRecord[role] === undefined) {
              rolesValid = false;
              break;
            }
          }
        }
      }
    }
    if (!rolesValid) {
      const receivedKeys =
        rawRoles !== null && typeof rawRoles === 'object' && !Array.isArray(rawRoles)
          ? Object.entries(rawRoles)
              .filter(([, entry]) => entry !== undefined)
              .map(([key]) => key)
          : [];
      throw new RetikzPlotError(
        `plot: coordinate definition "${coordinateOperation.type}" returned frame roles [${receivedKeys.join(', ')}]; frame roles must match definition roles [${roles.join(', ')}]`,
        {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: { providerKey: coordinateOperation.type, expected: `[${roles.join(', ')}]`, received: receivedKeys },
        },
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

    guideReserve = addMarginReserve(guideReserve, delta);
  }
};
