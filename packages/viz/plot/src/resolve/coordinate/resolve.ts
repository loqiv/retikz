import { assertFieldOrders, BuiltinDataScale, createDataView, resolveCategoryDomain } from '@retikz/data';

import type {
  AnyCoordinateDefinition,
  CoordinateFrame,
  DimensionRole,
  DomainPaddingScale,
  PositionScale,
} from '../../contract';
import {
  intervalExtentBoundOf,
  isBuiltinScaleOperation,
  markPositionInputs,
  positionForRole,
  readCoordinateScaleNames,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import { createPositionChannelDefinitions } from '../../providers';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotMark,
  IRPlotScaleOperation,
} from '../../schemas';
import { PlotMark, PlotGuide } from '../../schemas';
import type { MarkDataView } from '../mark';
import type { PointPaddingResolution } from '../scale';
import {
  assertBaselineScaleCompatible,
  assertScaleFieldCompatible,
  derivePositionScale,
  markDomainPaddingOf,
  resolveBuiltinPositionOperation,
  resolvePointPadding,
  resolvePositionScale,
  resolvePositionScaleContinuity,
  resolvePositionScalePolicy,
  resolvePositionMapping,
  createDomainPaddingScale,
  scaleScalarOf,
} from '../scale';
import { createRoleDataAccess } from './role-data';
import type { CoordinateFrameResolution, CoordinateResolveContext } from './types';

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

/** 校验内置 mark 的位置编码与属性键是否属于当前坐标系角色，未识别角色直接报错 */
const assertKnownPositionEncodingRoles = (
  coordinateType: string,
  roles: ReadonlyArray<DimensionRole>,
  marks: ReadonlyArray<IRPlotMark>,
): void => {
  const roleSet = new Set<string>(roles);

  for (const mark of marks) {
    const encoding = Object.assign({}, ...markPositionInputs(mark));
    const boundRoles = mark.type === PlotMark.Interval ? Object.keys(mark.encodings?.bounds ?? {}) : [];
    const properties =
      mark.properties !== undefined && 'position' in mark.properties ? (mark.properties.position ?? {}) : {};

    for (const key of new Set([...Object.keys(encoding ?? {}), ...boundRoles, ...Object.keys(properties)])) {
      if (!roleSet.has(key)) {
        throw new RetikzPlotError(
          `plot: ${coordinateType} coordinate system does not support encoding role "${key}" on ${mark.type} marks (valid roles: ${roles.join(', ')})`,
        );
      }
    }
  }
};

/** 按坐标系合法角色集校验每根 axis guide 的 dimension，非法维度直接报错 */
const assertValidGuideDimensions = (
  coordinateType: string,
  roles: ReadonlyArray<DimensionRole>,
  axisGuides: Array<IRPlotAxisGuide>,
): void => {
  const valid = roles;

  for (const guide of axisGuides) {
    if (!valid.includes(guide.dimension)) {
      throw new RetikzPlotError(
        `plot: ${coordinateType} coordinate system does not support axis dimension "${guide.dimension}" (valid dimensions: ${valid.join(', ')})`,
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
  const required = roles;

  for (const mark of marks) {
    // interval：未声明显式 `[from, to]` 边界的角色须提供 `encodings.position[channel]`
    if (mark.type === PlotMark.Interval) {
      for (const channel of required) {
        if (intervalExtentBoundOf(mark, channel) !== undefined) continue;
        if (positionForRole(mark, channel) === undefined) {
          throw new RetikzPlotError(
            `plot: ${coordinateType} coordinate system requires the "${channel}" position channel on ${mark.type} marks, but it is missing`,
          );
        }
      }
      continue;
    }

    for (const encoding of markPositionInputs(mark)) {
      for (const channel of required) {
        if (encoding[channel] === undefined)
          throw new RetikzPlotError('Coordinate ' + coordinateType + ' requires position role ' + channel);
      }
    }
  }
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
    lowerGuide,
    lowerCustomAxis,
    markDataViews: providedMarkDataViews,
    roleMarkDataViews,
    coordinate,
    markPadding,
    paddingMarkDataViews,
    domainPaddingScope,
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
  const node = source;
  const rootDataView = createDataView(rows, model);
  const markDataViews =
    providedMarkDataViews ?? node.marks.map((mark, markIndex) => ({ markIndex, mark, dataView: rootDataView }));
  assertFieldOrders(model, fieldOrderRegistry);
  for (const entry of markDataViews) assertFieldOrders(entry.dataView.model, fieldOrderRegistry);
  const markDataViewsForRole = (role: DimensionRole): Array<MarkDataView> => roleMarkDataViews?.[role] ?? markDataViews;
  const coordinateOperation = coordinate ?? node.coordinate;
  if (coordinateOperation === undefined) {
    throw new RetikzPlotError('plot: default coordinate view is not registered');
  }

  const coordinateDefinition = requireCoordinateDefinition(coordinateOperation, coordinateRegistry);
  const roles = coordinateDefinition.roles;
  const axisGuides = (node.guides ?? []).filter((guide): guide is IRPlotAxisGuide => guide.type === PlotGuide.Axis);
  const scaleByName = new Map(node.scales.map(scale => [scale.name, scale] as const));
  const positionChannels = createPositionChannelDefinitions(roles, context.channels);

  // 建 frame 前校验：guide 维度按坐标系合法集校验，并检查 mark 必填位置角色
  assertValidGuideDimensions(coordinateOperation.type, roles, axisGuides);
  assertKnownPositionEncodingRoles(coordinateOperation.type, roles, node.marks);
  assertRequiredPositionChannels(coordinateOperation.type, roles, node.marks);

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
        channels: context.channels,
        role,
      }) === 'discrete'
    );
  };

  const { collectValues, collectAxisTicks, roleFieldTypes, resolveRoleOrder } = createRoleDataAccess(
    node,
    rows,
    markRegistry,
    markDataViewsForRole,
    isExplicitDiscreteScale,
  );

  // 解析角色比例尺：显式绑定时查表并校验该角色全部字段类型；省略时按字段类型派生，混类型时报错
  const resolveScaleForRole = (
    role: DimensionRole,
    scaleName: string | undefined,
    values: Array<unknown>,
  ): IRPlotScaleOperation => {
    const types = roleFieldTypes(role);

    // 解析该 role 有效 order 并检查顺序冲突，无论 scale 显式与否都先校验
    const order = resolveRoleOrder(role);
    let def: IRPlotScaleOperation;
    if (scaleName !== undefined) {
      const found = scaleByName.get(scaleName);
      if (!found) throw new RetikzPlotError(`plot: coordinate.${role} references unknown scale "${scaleName}"`);
      if (node.data.model !== undefined) {
        for (const type of types)
          assertScaleFieldCompatible(role, found.type, type, scaleName, {
            registry: scaleRegistry,
            channels: context.channels,
            role,
          });
      }

      def = found;
    } else {
      const distinct = [...new Set(types)];
      if (distinct.length > 1) {
        throw new RetikzPlotError(
          `plot: coordinate.${role} omitted but its bound fields have mixed types [${distinct.join(', ')}]; declare an explicit scale`,
        );
      }

      def = derivePositionScale(distinct[0], `__${role}`);
    }

    // order 注入：仅当字段有非默认 order 且该 scale 是内置 band/point 且 domain 未显式给（显式 domain 优先、压过 order）
    if (
      order !== undefined &&
      isBuiltinScaleOperation(def) &&
      (def.type === BuiltinDataScale.Band || def.type === BuiltinDataScale.Point) &&
      def.domain === undefined
    ) {
      return { ...def, domain: resolveCategoryDomain(values, order, fieldOrderRegistry) };
    }

    return def;
  };

  const assertPositionRole = (role: DimensionRole) => {
    const def = positionChannels.get(role);
    if (def === undefined) {
      throw new RetikzPlotError(
        `plot: ${coordinateOperation.type} coordinate system does not support encoding role "${role}" (valid roles: ${roles.join(', ')})`,
      );
    }
  };

  const automaticPadding = new Map<string, PointPaddingResolution>();
  const resolvedScaleCache = new Map<string, IRPlotScaleOperation>();
  const roleByScale = new WeakMap<IRPlotScaleOperation, DimensionRole>();
  const resolveScaleWithPadding = (
    role: DimensionRole,
    scaleName: string | undefined,
    values: Array<unknown>,
    valuesIdentity?: string,
  ): IRPlotScaleOperation => {
    const cacheKey = valuesIdentity === undefined ? undefined : `${role}|${scaleName ?? ''}|${valuesIdentity}`;
    if (cacheKey !== undefined) {
      const cached = resolvedScaleCache.get(cacheKey);
      if (cached !== undefined) return cached;
    }
    assertPositionRole(role);
    const operation = resolveScaleForRole(role, scaleName, values);
    const cacheAndReturn = (result: IRPlotScaleOperation): IRPlotScaleOperation => {
      if (cacheKey !== undefined) resolvedScaleCache.set(cacheKey, result);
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
    const cartesian = coordinateOperation.type === 'cartesian2D' || coordinateOperation.type === 'cartesian1D';
    const baseIncreasing =
      Array.isArray(rawRange) && typeof rawRange[0] === 'number' && typeof rawRange[1] === 'number'
        ? rawRange[1] >= rawRange[0]
        : !(cartesian && role === 'y');
    const increasing = operation.reverse === true ? !baseIncreasing : baseIncreasing;

    const automatic = resolvePointPadding(
      markDataViewsForRole(role),
      node.scales,
      role,
      {
        cartesian,
        increasing,
        continuous:
          resolvePositionScaleContinuity(operation, {
            registry: scaleRegistry,
            channels: context.channels,
            role,
          }) === 'continuous',
      },
      context.markPadding?.maximumRadiusOf,
    );
    automaticPadding.set(role, automatic);

    const scaleDefinition = resolvePositionScalePolicy(operation.type, {
      registry: scaleRegistry,
      channels: context.channels,
      role,
    });
    if (
      automatic.points.length > 0 ||
      ((automatic.minimum.lower > 0 || automatic.minimum.upper > 0) &&
        coordinateDefinition.domainPadding?.roles.includes(role) &&
        scaleDefinition !== undefined)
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

  // 由 coordinateDefinition.resolve 产出后回填，供惰性 domainPadding samples() 在求值期读取
  const paddingFrameRef: { current?: CoordinateFrame } = {};
  const requirePaddingFrame = (): CoordinateFrame => {
    if (paddingFrameRef.current === undefined) {
      throw new RetikzPlotError(
        `plot: coordinate "${coordinateOperation.type}" sampled domainPadding before its frame was resolved`,
      );
    }

    return paddingFrameRef.current;
  };

  const valuesIdentityByArray = new WeakMap<Array<unknown>, string>();
  const collectTrackedValues = (
    role: DimensionRole,
    axis: 'primary' | 'secondary' | undefined,
    includeBaseline: boolean,
  ): Array<unknown> => {
    const values = collectValues(role, axis, includeBaseline);
    valuesIdentityByArray.set(values, `${role}|${axis ?? ''}|${includeBaseline ? 1 : 0}`);
    return values;
  };

  const resolveScaleForDefinitionRole = (
    role: DimensionRole,
    scaleName: string | undefined,
    values: Array<unknown>,
  ): IRPlotScaleOperation => {
    // 同一 Source 尺度可用于多个角色，各角色拥有独立的输出方向和范围
    const operation = { ...resolveScaleWithPadding(role, scaleName, values, valuesIdentityByArray.get(values)) };
    roleByScale.set(operation, role);
    return operation;
  };

  const paddedScales = new Map<string, PositionScale>();
  const roleAxisFor = (role: DimensionRole): 'primary' | 'secondary' | undefined =>
    role === 'x' ? 'primary' : role === 'y' ? 'secondary' : undefined;
  const paddedRoles = new Set(
    roles.filter(role => {
      const values = collectTrackedValues(role, roleAxisFor(role), role === 'y');
      const scale = resolveScaleForDefinitionRole(role, coordinateScaleNames[role], values);
      return markDomainPaddingOf(scale) !== undefined;
    }),
  );
  const mappingsByRole = new Map<string, DomainPaddingScale>();
  if (paddedRoles.size > 0) {
    if (markPadding === undefined || coordinateDefinition.domainPadding === undefined) {
      throw new RetikzPlotError(`coordinate "${coordinateOperation.type}" has no mark domainPadding capability`);
    }

    for (const role of paddedRoles) {
      if (!coordinateDefinition.domainPadding.roles.includes(role)) {
        throw new RetikzPlotError(`coordinate role "${role}" does not support mark domainPadding`);
      }
    }

    for (const role of roles) {
      const values = collectTrackedValues(role, roleAxisFor(role), role === 'y');
      const scaleName = coordinateScaleNames[role];
      const operation = resolveScaleForDefinitionRole(
        role,
        typeof scaleName === 'string' ? scaleName : undefined,
        values,
      );
      const definition = resolvePositionScalePolicy(operation.type, {
        registry: scaleRegistry,
        channels: context.channels,
        role,
      });
      if (definition === undefined) {
        throw new RetikzPlotError(`scale "${operation.name}" does not support mark domainPadding`);
      }

      const positionPolicy = definition;
      const group = markPadding.groupOf(operation.name, role, markDataViewsForRole(role));
      if (paddedRoles.has(role)) {
        mappingsByRole.set(
          role,
          markPadding.mappingOf(group, () => {
            const effective = resolveBuiltinPositionOperation(
              { ...operation, domainPadding: undefined },
              values,
              [0, 1],
            );
            return createDomainPaddingScale(
              resolvePositionMapping(effective, values, [0, 1], {
                registry: scaleRegistry,
                channels: context.channels,
                role,
              }),
              operation.name,
              positionPolicy,
              operation.reverse,
            );
          }),
        );
      } else {
        // 非留白角色只需归一化样本以判定边界有效性，不要求实现留白所需的逆映射能力
        const effective = resolveBuiltinPositionOperation({ ...operation, domainPadding: undefined }, values, [0, 1]);
        const resolvedMapping = resolvePositionMapping(effective, values, [0, 1], {
          registry: scaleRegistry,
          channels: context.channels,
          role,
        });
        const normalizedMapping = resolvedMapping.rebuild?.({ range: [0, 1], clamp: false }) ?? resolvedMapping;
        const [r0, r1] = normalizedMapping.range;
        const normalize = (value: unknown): number => {
          const mapped = normalizedMapping.map(scaleScalarOf(value));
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
    }
  }

  const buildPositionScale = (
    operation: IRPlotScaleOperation,
    values: Array<unknown>,
    range: readonly [number, number],
  ): PositionScale => {
    const role = roleByScale.get(operation);
    const padding = markDomainPaddingOf(operation);
    if (padding === undefined)
      return resolvePositionScale(operation, values, range, {
        registry: scaleRegistry,
        channels: context.channels,
        role,
      });

    const existing = role === undefined ? undefined : paddedScales.get(role);
    if (existing !== undefined) return existing;

    const mapping = role === undefined ? undefined : mappingsByRole.get(role);
    if (role === undefined || mapping === undefined || markPadding === undefined)
      throw new RetikzPlotError(`scale "${operation.name}" has no padding role`);

    const roleIndex = roles.indexOf(role);
    const localViews = paddingMarkDataViews ?? markDataViews;
    const paddingContext = markPadding;
    const automatic = automaticPadding.get(role);
    const group = markPadding.groupOf(operation.name, role, markDataViewsForRole(role));

    const samples = () => {
      const paddingFrame = requirePaddingFrame();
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
          if (participant !== undefined || markDataViewsForRole(role).some(candidate => candidate.mark.id === id))
            continue;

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
          if (placed !== undefined && placedTarget === undefined)
            throw new RetikzPlotError(`mark "${id}" padding target must identify its placement target`);

          const effectiveMapped = placedTarget?.mappedRoles ?? mapped;
          if (coordinateDefinition.domainPadding?.measure !== undefined && effectiveMapped == null)
            throw new RetikzPlotError(
              `coordinate "${coordinateOperation.type}" requires mapped roles for domainPadding measurement`,
            );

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
            )
              throw new RetikzPlotError(`mark "${id}" screen placement cannot be measured in role space`);
          }

          const currentRange = paddingFrame.roleScales?.[role]?.range();
          const radius = target.extent[roleIndex];
          const [lowerScreenExtent, upperScreenExtent] = ((): readonly [number, number] => {
            if (target.screenOffset === undefined) return [radius, radius];
            const [dx, dy] = target.screenOffset;
            const unitNormal =
              effectiveMapped == null
                ? null
                : (paddingFrame.placementBoundary?.unitNormal(role, effectiveMapped) ?? null);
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
          )
            throw new RetikzPlotError(
              `coordinate "${coordinateOperation.type}" returned invalid domainPadding extents`,
            );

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

    const scale = markPadding.scaleOf({ groupKey: group, scopeKey: domainPaddingScope ?? 'root' }, padding, samples, {
      mapping,
      initialRange:
        'range' in operation && Array.isArray(operation.range) ? (operation.range as [number, number]) : range,
      reverse: operation.reverse,
      minimum: automatic?.minimum,
      participants: automatic?.points.map(({ view }) => view.mark),
    });
    paddedScales.set(role, scale);

    return scale;
  };

  // 图例预留按位置在对应边让出带宽，绘图区据此收窄
  const resolution = coordinateDefinition.resolve(parsedCoordinateOperation as never, {
    width,
    height,
    fontSize,
    ...(labelGap !== undefined ? { labelGap } : {}),
    ...(margin !== undefined ? { margin } : {}),
    ...(layoutReserve !== undefined ? { layoutReserve } : {}),
    legendReserve: legendReserve ?? {},
    textMeasurer,
    ...(plotAreaOverride !== undefined ? { plotAreaOverride } : {}),
    ...(roleRangeOverrides !== undefined ? { roleRangeOverrides } : {}),
    ...(guideRoleRangeOverrides !== undefined ? { guideRoleRangeOverrides } : {}),
    ...(provenance !== undefined ? { provenance } : {}),
    collectRoleValues: (role, opts) => collectTrackedValues(role, undefined, opts?.includeBaseline ?? false),
    collectPositionValues: (role, opts) => collectTrackedValues(role, opts?.axis, opts?.includeBaseline ?? false),
    collectAxisTicks,
    resolveGuideTicks,
    sampleVisibleGuideTicks,
    resolveScaleForRole: resolveScaleForDefinitionRole,
    resolvePositionScaleContinuity: operation =>
      resolvePositionScaleContinuity(operation, {
        registry: scaleRegistry,
        channels: context.channels,
        role: roleByScale.get(operation),
      }),
    buildPositionScale,
    assertBaselineScaleCompatible: (scaleType, marks, role) =>
      assertBaselineScaleCompatible(scaleType, marks, { registry: scaleRegistry, channels: context.channels, role }),
    axisGuides,
    lowerGuide,
    lowerCustomAxis,
    rows,
    marks: node.marks,
  });

  paddingFrameRef.current = resolution.frame;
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

  return {
    frame: resolution.frame,
    gridLayers: resolution.gridLayers,
    axisLayers: resolution.axisLayers,
    plotArea: resolution.plotArea,
  };
};
