import { BuiltinDataTransform } from '@retikz/data';
import type { IRPlotIntervalMark, LabelResolver } from '@retikz/plot';

import { RetikzPlotVanillaError } from '../../error';
import type { PlotDeclarationNormalizationState, PlotDeclarationScopeContext } from './contracts';
import type { InputPlotIntervalMark } from './input-marks';

/** 收集某 mark 的运行时 resolveLabel；仅在配置 mark id 时按 id 注册，且不会进入 IR */
export const recordResolveLabel = (
  into: PlotDeclarationNormalizationState,
  id: string | undefined,
  resolveLabel: LabelResolver | undefined,
): void => {
  if (resolveLabel === undefined) return;
  if (id === undefined) {
    throw new RetikzPlotVanillaError(
      'buildPlotIR: resolveLabel needs a mark id to be injected at runtime; set the mark id prop',
    );
  }

  into.resolveLabels[id] = resolveLabel;
};

/** 将区间作者糖展开为分组 Source，数据算法仍交给 Data */
export const normalizeIntervalDeclaration = (
  input: InputPlotIntervalMark,
  context: PlotDeclarationScopeContext,
  into: PlotDeclarationNormalizationState,
): void => {
  const {
    angle,
    x0,
    x1,
    width,
    direction: rawDirection,
    group,
    arrangement: explicitArrangement,
    stackOffset,
    percent,
    stack,
    resolveLabel,
    ...source
  } = input;

  const encodings: NonNullable<IRPlotIntervalMark['encodings']> = {
    ...source.encodings,
    position: { ...source.encodings?.position },
    bounds: { ...source.encodings?.bounds },
  };
  const xInput = source.encodings?.position?.x;
  const yInput = source.encodings?.position?.y;
  const x = xInput !== undefined && 'field' in xInput ? xInput.field : undefined;
  const y = yInput !== undefined && 'field' in yInput ? yInput.field : undefined;
  const series = encodings.series;
  const arrangementGroup = group ?? series;
  const direction = rawDirection ?? 'vertical';
  const arrangement =
    explicitArrangement ??
    (percent === true ? 'normalize-stack' : stack ? 'stack' : arrangementGroup !== undefined ? 'dodge' : undefined);

  if (percent === true && explicitArrangement !== undefined && explicitArrangement !== 'normalize-stack') {
    throw new RetikzPlotVanillaError('Interval percent cannot be mixed with another arrangement');
  }
  if (stackOffset !== undefined && arrangement === 'normalize-stack') {
    throw new RetikzPlotVanillaError('Interval stackOffset cannot be mixed with normalize-stack');
  }

  const hasExplicitPosition =
    source.encodings?.position?.x !== undefined || source.encodings?.position?.y !== undefined;
  const hasExplicitBounds = source.encodings?.bounds?.x !== undefined || source.encodings?.bounds?.y !== undefined;

  if (angle !== undefined) {
    if (
      hasExplicitPosition ||
      hasExplicitBounds ||
      [x0, x1, width, rawDirection, stack, percent, explicitArrangement, stackOffset].some(value => value !== undefined)
    ) {
      throw new RetikzPlotVanillaError(
        'Interval angle cannot be mixed with position, extent, width, direction, arrangement, stack or bounds',
      );
    }

    into.shortcutTransforms.push({
      kind: BuiltinDataTransform.Stack,
      params: { y: angle, ...(series === undefined ? {} : { groupBy: series }) },
    });
    encodings.bounds = {
      x: { from: { field: 'y0' }, to: { field: 'y1' } },
      y: { from: { fraction: 'start' }, to: { fraction: 'end' } },
    };
    if (encodings.color === undefined && source.properties?.color === undefined) {
      encodings.color = series ?? group ?? angle;
    }
    into.hasSector = true;
  } else if (hasExplicitBounds) {
    if (
      [rawDirection, width, x0, x1, stack, percent, explicitArrangement, stackOffset, group].some(
        value => value !== undefined,
      )
    ) {
      throw new RetikzPlotVanillaError(
        'Interval direction, width, x0/x1, group or stack arrangement cannot be mixed with explicit bounds',
      );
    }

    if (source.encodings?.bounds?.x !== undefined && 'group' in source.encodings.bounds.x) into.hasBar = true;
    if (source.encodings?.bounds?.y !== undefined && 'group' in source.encodings.bounds.y) into.hasRect = true;
  } else {
    const bounds = (encodings.bounds ??= {});
    const histogram = x0 !== undefined && x1 !== undefined;
    const proportional = width !== undefined;

    if ((x0 === undefined) !== (x1 === undefined)) {
      throw new RetikzPlotVanillaError('Interval x0 and x1 must be set together');
    }
    if (
      proportional &&
      (histogram ||
        arrangement !== undefined ||
        stackOffset !== undefined ||
        group !== undefined ||
        series !== undefined)
    ) {
      throw new RetikzPlotVanillaError(
        'Interval proportional width cannot be mixed with histogram or grouped arrangement',
      );
    }
    if (histogram && (direction === 'horizontal' || arrangement !== undefined)) {
      throw new RetikzPlotVanillaError('Interval histogram cannot be mixed with horizontal direction or arrangement');
    }

    const categoryField = direction === 'horizontal' ? y : x;
    const valueField = direction === 'horizontal' ? x : y;
    if (valueField === undefined || (!histogram && !proportional && categoryField === undefined)) {
      throw new RetikzPlotVanillaError('Interval requires value and category position fields, or explicit bounds');
    }

    const bandRole = direction === 'horizontal' ? 'y' : 'x';
    const valueRole = direction === 'horizontal' ? 'x' : 'y';
    if ((arrangement === 'stack' || arrangement === 'normalize-stack') && arrangementGroup === undefined) {
      throw new RetikzPlotVanillaError('Interval stack requires group or series');
    }

    if (arrangement === 'normalize-stack') {
      if (categoryField === undefined) {
        throw new RetikzPlotVanillaError('Interval normalize-stack requires a category field');
      }
      into.shortcutTransforms.push({
        kind: BuiltinDataTransform.Normalize,
        params: { field: valueField, groupBy: [categoryField], basis: 'percent' },
      });
    }

    if ((arrangement === 'stack' || arrangement === 'normalize-stack') && arrangementGroup !== undefined) {
      into.shortcutTransforms.push({
        kind: BuiltinDataTransform.Stack,
        params: {
          x: categoryField,
          y: valueField,
          groupBy: arrangementGroup,
          ...(arrangement === 'stack' && stackOffset !== undefined ? { offset: stackOffset } : {}),
        },
      });
      bounds[valueRole] = { from: { field: 'y0' }, to: { field: 'y1' } };
      delete encodings.position?.[valueRole];
    }

    if (proportional) {
      const startField = `${bandRole}0`;
      const endField = `${bandRole}1`;
      into.shortcutTransforms.push({
        kind: BuiltinDataTransform.Stack,
        params: { y: width, startField, endField },
      });
      bounds[bandRole] = { from: { field: startField }, to: { field: endField } };
    } else if (histogram) {
      bounds.x = { from: { field: x0 }, to: { field: x1 } };
    } else {
      if (arrangement === 'dodge' && arrangementGroup !== undefined) bounds[bandRole] = { group: arrangementGroup };
      if (bandRole === 'x') into.hasBar = true;
      else into.hasRect = true;
    }

    if (direction === 'horizontal') into.hasHorizontalBar = true;
  }

  if (encodings.color === undefined && source.properties?.color === undefined && arrangementGroup !== undefined) {
    encodings.color = arrangementGroup;
  }
  if (Object.keys(encodings.position ?? {}).length === 0) delete encodings.position;
  if (Object.keys(encodings.bounds ?? {}).length === 0) delete encodings.bounds;

  const mark: IRPlotIntervalMark = {
    ...context,
    ...source,
    type: 'interval',
    encodings,
    ...(source.properties === undefined ? {} : { properties: source.properties }),
  };
  into.marks.push(mark);
  recordResolveLabel(into, mark.id, resolveLabel);
};
