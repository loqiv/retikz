import type { IRChild, IRPath, IRStep, IRTarget } from '@retikz/core';
import { getPathStepSlots } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { IRRibbonWidth } from '@retikz/extension';
import type { Position } from '@retikz/math';

import type {
  CoordinateFrame,
  MarkChannels,
  InputMarkInstance,
  MarkInstance,
  MarkLoweringContext,
  PlotFieldCollector,
} from '../../../contract';
import {
  expandMarkInstances,
  mapPositionInput,
  PlotWarningCode,
  runWithDiagnosticRowIndex,
  parseCoordinateProjection,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { CoordinateConnection, IRPlotLinkMark, IRPlotPositionBinding, IRPlotLinkEndpoint } from '../../../schemas';
import { LinkMarkKind, LinkMarkSchema } from '../../../schemas';
import {
  applyPathChannelDeliveries,
  attachMarkAnchor,
  attachMarkLayer,
  buildGeometryMarkLabels,
  collectCommonEncodingFields,
  decorateDatum,
  DEFAULT_FILL,
  getChannelValueResolver,
  LINE_STROKE_WIDTH,
  pickPathHostProperties,
  pickPathStyleProperties,
  pointsToSteps,
} from '../_shared';
import type { MarkDefinition } from '../types';
import { createLinkStepsLowerer } from './link-steps';

type SplitLinkInstanceProperties = {
  connection?: CoordinateConnection;
  host: Partial<IRPath>;
  label?: NonNullable<IRPlotLinkMark['properties']>['label'];
  marks?: IRPath['marks'];
  arrow?: IRPath['arrow'];
  style: NonNullable<IRPath['style']>;
};

const splitLinkInstanceProperties = (properties: IRPlotLinkMark['properties']): SplitLinkInstanceProperties => {
  if (properties === undefined) return { host: {}, style: {} };
  const style = pickPathStyleProperties(properties);
  if (properties.kind === LinkMarkKind.Ribbon) {
    return {
      connection: properties.connection,
      host: pickPathHostProperties(properties, false),
      label: properties.label,
      style,
    };
  }
  return {
    connection: properties.connection,
    host: pickPathHostProperties(properties, true),
    label: properties.label,
    marks: properties.marks,
    arrow: properties.arrow,
    style,
  };
};

/** 收集连接图元专属的目标键与流带宽度字段 */
const collectLinkSpecificFields = (mark: IRPlotLinkMark, fields: PlotFieldCollector): void => {
  if ('steps' in mark.encodings) {
    for (const step of mark.encodings.steps) {
      for (const { value } of getPathStepSlots(step)) {
        if ('mark' in value && 'field' in value.key) fields.addField(value.key.field);
      }
    }
  } else {
    for (const endpoint of [mark.encodings.from, mark.encodings.to]) {
      if ('mark' in endpoint && 'field' in endpoint.key) fields.addField(endpoint.key.field);
    }
  }
  fields.addChannel(mark.encodings.ribbon?.width);
  fields.addChannel(mark.encodings.ribbon?.endWidth);
};

/** 按实例生成完整步骤或端点连接，共享路径宿主外观、丝带与追溯 */
export const lowerLinkInstances = (
  mark: IRPlotLinkMark,
  input: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  context?: MarkLoweringContext,
): IRChild | null => {
  const hasSteps = 'steps' in mark.encodings;
  const hasMarkTargets = !('steps' in mark.encodings) && ('mark' in mark.encodings.from || 'mark' in mark.encodings.to);
  if (mark.properties?.projection !== undefined) {
    if (hasSteps) {
      throw new RetikzPlotError('Explicit steps cannot use projection');
    }
    if (hasMarkTargets) {
      throw new RetikzPlotError(`Link mark "${mark.id ?? context?.markIndex}" cannot use projection with mark targets`);
    }
    if (mark.properties.connection === 'straight') {
      throw new RetikzPlotError(
        `Link mark "${mark.id ?? context?.markIndex}" cannot use projection with straight connection`,
      );
    }
  }
  const projection = parseCoordinateProjection(mark.properties?.projection, frame, 'segment');
  const segmentOptions = projection === undefined ? undefined : { params: projection };
  const children: Array<IRChild> = [];
  const diagnostics = context?.diagnostics;
  const rowOffset = context?.rowIndexOffset ?? 0;
  const { connection, host, label, marks, arrow, style } = splitLinkInstanceProperties(mark.properties);

  const labelResolver = channels.labelTexts?.[0];
  const fillResolver = getChannelValueResolver(channels, 'fill');
  const fillDefault = mark.properties?.fill;
  const strokeResolver = getChannelValueResolver(channels, 'stroke');
  const strokeDefault = mark.properties?.stroke;
  const colorResolver = getChannelValueResolver(channels, 'color');
  const colorDefault = mark.properties?.color ?? channels.defaultColor;

  const isRibbon = mark.properties?.kind === LinkMarkKind.Ribbon;
  const ribbonOptions = mark.properties?.kind === LinkMarkKind.Ribbon ? mark.properties.ribbon : undefined;
  const ribbonSourceWidth = ribbonOptions?.width;
  const ribbonWidthResolver = isRibbon ? getChannelValueResolver(channels, 'ribbon.width') : undefined;
  const ribbonEndWidthResolver = isRibbon ? getChannelValueResolver(channels, 'ribbon.endWidth') : undefined;

  const roleScales = frame.roleScales;
  const roles = frame.roles;

  if (hasMarkTargets && connection === 'coordinate') {
    throw new RetikzPlotError(
      `Link mark "${mark.id ?? context?.markIndex}" cannot use coordinate connection with mark targets`,
    );
  }
  if (!hasSteps && !hasMarkTargets && connection !== 'straight' && frame.projectSegment === undefined) {
    throw new RetikzPlotError('Coordinate connection requires projectSegment');
  }

  const mapEndpoint = (
    position: Partial<Record<string, IRPlotPositionBinding>>,
    row: DataRecord | undefined,
  ): Array<number> => {
    const mapped = new Array<number>(roles.length);
    for (let i = 0; i < roles.length; i += 1) {
      const role = roles[i];
      const roleScale = roleScales?.[role];
      const binding = position[role];
      if (roleScale === undefined || binding === undefined) {
        throw new RetikzPlotError('Link endpoint requires role ' + role);
      }
      const value = mapPositionInput(binding, roleScale, row);
      if (!Number.isFinite(value) && !('field' in binding)) {
        throw new RetikzPlotError('Link endpoint cannot map role ' + role);
      }
      mapped[i] = value;
    }
    return mapped;
  };

  const resolveEndpointTarget = (
    endpoint: IRPlotLinkEndpoint,
    role: string,
    instance: MarkInstance,
    row: DataRecord | undefined,
  ): IRTarget | undefined => {
    if ('mark' in endpoint) {
      if (context?.targets === undefined) throw new RetikzPlotError('Mark target resolution requires a plot view');
      return context.targets.reference(endpoint, instance, {
        markType: mark.type,
        markId: mark.id,
        markIndex: context.markIndex,
        role,
        ...(instance.kind === 'row'
          ? { kind: 'row', transformedIndex: instance.transformedIndex }
          : { kind: 'single' }),
      });
    }
    const mapped = mapEndpoint(endpoint, row);
    if (!mapped.every(Number.isFinite)) return undefined;
    const projected = frame.projectMappedRoles?.(mapped);
    if (projected == null || !projected.every(Number.isFinite)) {
      throw new RetikzPlotError('Link endpoint requires valid mapped-role projection');
    }
    return projected;
  };

  const resolveRibbonWidth = (row: DataRecord | undefined): IRRibbonWidth | null => {
    const widthValue = row === undefined ? undefined : ribbonWidthResolver?.(row);
    const endValue = row === undefined ? undefined : ribbonEndWidthResolver?.(row);
    switch (ribbonSourceWidth?.kind) {
      case 'taper':
        return {
          ...ribbonSourceWidth,
          start: widthValue ?? ribbonSourceWidth.start,
          end: endValue ?? ribbonSourceWidth.end,
        };
      case 'profile':
      case 'stops':
        return ribbonSourceWidth;
      default: {
        const start = widthValue ?? ribbonSourceWidth?.value;
        if (start === undefined) return null;
        return endValue === undefined ? { kind: 'fixed', value: start } : { kind: 'taper', start, end: endValue };
      }
    }
  };

  const lowerSteps = 'steps' in mark.encodings ? createLinkStepsLowerer(mark, frame, context) : undefined;
  const endpoints = 'steps' in mark.encodings ? undefined : mark.encodings;

  for (const instance of expandMarkInstances(input)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const occurrenceIndex = instance.kind === 'row' ? rowOffset + instance.transformedIndex : undefined;

    let steps: Array<IRStep>;
    if (lowerSteps !== undefined) {
      steps = lowerSteps(instance);
    } else if (endpoints === undefined) {
      continue;
    } else if ('mark' in endpoints.from || 'mark' in endpoints.to) {
      const from = resolveEndpointTarget(endpoints.from, 'from', instance, row);
      const to = resolveEndpointTarget(endpoints.to, 'to', instance, row);
      if (from === undefined || to === undefined) {
        if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
          diagnostics.report({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: from === undefined ? 'from' : 'to',
            row,
            rowIndex: occurrenceIndex,
            message: 'Link endpoint field value is missing or unmappable; datum skipped',
          });
        }
        continue;
      }
      steps = [
        { type: 'step', kind: 'move', to: from },
        { type: 'step', kind: 'line', to },
      ];
    } else {
      const start = mapEndpoint(endpoints.from, row);
      const end = mapEndpoint(endpoints.to, row);
      if (!start.every(Number.isFinite) || !end.every(Number.isFinite)) {
        if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
          diagnostics.report({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: !start.every(Number.isFinite) ? 'from' : 'to',
            row,
            rowIndex: occurrenceIndex,
            message: 'Link endpoint field value is missing or unmappable; datum skipped',
          });
        }
        continue;
      }
      const points =
        connection === 'straight'
          ? [frame.projectMappedRoles?.(start), frame.projectMappedRoles?.(end)]
          : frame.projectSegment!(start, end, segmentOptions);
      if (!points || points.length < 2 || points.some(point => !point || !point.every(Number.isFinite))) {
        throw new RetikzPlotError('Link endpoints require valid mapped-role projection');
      }
      steps = pointsToSteps(points as Array<Position>, false) ?? [];
    }

    const emitInstance = (): void => {
      const resolvedLabels = buildGeometryMarkLabels(label, {
        mark,
        row,
        labelResolver,
        encodings: mark.encodings.label,
        channels,
      });
      const fill = (row === undefined ? undefined : fillResolver?.(row)) ?? fillDefault;
      const stroke =
        (row === undefined ? undefined : strokeResolver?.(row)) ??
        strokeDefault ??
        (row === undefined ? undefined : colorResolver?.(row)) ??
        colorDefault ??
        DEFAULT_FILL;

      let child: IRPath;
      if (isRibbon) {
        const width = resolveRibbonWidth(row);
        if (width === null) return;
        child = {
          type: 'path',
          kind: 'ribbon',
          kindOptions: {
            ...ribbonOptions,
            width,
            ...(resolvedLabels === undefined ? {} : { label: resolvedLabels }),
          },
          ...host,
          style: { strokeWidth: LINE_STROKE_WIDTH, ...style, stroke, ...(fill === undefined ? {} : { fill }) },
          children: steps,
        };
      } else {
        child = {
          type: 'path',
          ...host,
          ...(marks === undefined ? {} : { marks }),
          ...(arrow === undefined ? {} : { arrow }),
          ...(resolvedLabels === undefined ? {} : { label: resolvedLabels }),
          style: { strokeWidth: LINE_STROKE_WIDTH, ...style, stroke, ...(fill === undefined ? {} : { fill }) },
          children: steps,
        };
      }
      applyPathChannelDeliveries(child, mark, row, channels);
      if (instance.kind === 'row') {
        child = decorateDatum(
          child,
          { row: instance.row, transformedIndex: instance.transformedIndex, markType: mark.type },
          context?.provenance,
        );
      }
      children.push(attachMarkAnchor(child, mark, instance, context));
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, emitInstance);
    } else {
      emitInstance();
    }
  }
  return children.length === 0 ? null : attachMarkLayer({ type: 'scope', children }, mark, context);
};

/** 内置 link mark definition */
export const linkMarkDefinition: MarkDefinition<IRPlotLinkMark> = {
  schema: LinkMarkSchema,
  host: 'path',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectLinkSpecificFields(mark, fields);
    collectCommonEncodingFields(mark, fields);
  },
  lower: lowerLinkInstances,
};
