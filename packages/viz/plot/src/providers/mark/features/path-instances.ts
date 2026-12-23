import type { IRChild, IRNodeLabel, IRPath, IRStep, IRTarget, IRPaintValue } from '@retikz/core';
import type { Position } from '@retikz/math';

import type { CoordinateFrame, MarkChannels, InputMarkInstance, MarkLoweringContext } from '../../../contract';
import {
  mapPositionInput,
  markInstances,
  PlotWarningCode,
  runWithDiagnosticRowIndex,
  unencodedMarkProperties,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { CoordinateConnection, IRPlotPathMark, IRPlotPositionBinding, IRPlotPathEndpoint } from '../../../schemas';
import {
  attachMarkLayer,
  attachMarkAnchor,
  decorateDatum,
  pointsToSteps,
  channelValueOf,
  channelDefaultOf,
  applyPathChannelDeliveries,
  buildGeometryMarkLabels,
  DEFAULT_FILL,
  LINE_STROKE_WIDTH,
} from '../_shared';
import { lowerPathSteps } from './path-steps';

/** 按实例生成完整步骤或端点连接，共享路径宿主外观与追溯 */
export const lowerPathInstances = (
  mark: IRPlotPathMark,
  input: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  context?: MarkLoweringContext,
): IRChild | null => {
  const children: Array<IRChild> = [];
  const diagnostics = context?.diagnostics;
  const rowOffset = context?.rowIndexOffset ?? 0;
  const properties = unencodedMarkProperties(mark);
  let connection: CoordinateConnection | undefined;
  let rotate: IRPath['rotate'];
  let scale: IRPath['scale'];
  let cornerRadius: IRPath['cornerRadius'];
  let label: NonNullable<IRPlotPathMark['properties']>['label'];
  let marks: IRPath['marks'];
  let arrow: IRPath['arrow'];
  let zIndex: IRPath['zIndex'];
  let animations: IRPath['animations'];
  let paintOnly: IRPath['paintOnly'];
  let pointerEvents: IRPath['pointerEvents'];
  let style: IRPath['style'] = {};
  if (properties !== undefined) {
    if (properties.kind === 'ribbon') {
      const {
        connection: c,
        rotate: r,
        scale: s,
        label: l,
        zIndex: z,
        animations: anim,
        paintOnly: po,
        pointerEvents: pe,
        curve: _curve,
        polar: _polar,
        kind: _kind,
        ribbon: _ribbon,
        ...rest
      } = properties;
      connection = c;
      rotate = r;
      scale = s;
      label = l;
      zIndex = z;
      animations = anim;
      paintOnly = po;
      pointerEvents = pe;
      style = rest;
    } else {
      const {
        connection: c,
        rotate: r,
        scale: s,
        cornerRadius: cr,
        label: l,
        marks: m,
        arrow: a,
        zIndex: z,
        animations: anim,
        paintOnly: po,
        pointerEvents: pe,
        curve: _curve,
        closure: _closure,
        closed: _closed,
        connectNulls: _connectNulls,
        polar: _polar,
        kind: _kind,
        ...rest
      } = properties;
      connection = c;
      rotate = r;
      scale = s;
      cornerRadius = cr;
      label = l;
      marks = m;
      arrow = a;
      zIndex = z;
      animations = anim;
      paintOnly = po;
      pointerEvents = pe;
      style = rest;
    }
  }

  for (const instance of markInstances(input)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const occurrenceIndex = instance.kind === 'row' ? rowOffset + instance.transformedIndex : undefined;

    const mapEndpoint = (position: Partial<Record<string, IRPlotPositionBinding>>): Array<number> =>
      frame.roles.map(role => {
        const roleScale = frame.roleScales?.[role];
        if (roleScale === undefined || position[role] === undefined) {
          throw new RetikzPlotError('Path endpoint requires role ' + role);
        }
        const mapped = mapPositionInput(position[role], roleScale, row);
        if (!Number.isFinite(mapped) && !('field' in position[role])) {
          throw new RetikzPlotError('Path endpoint cannot map role ' + role);
        }
        return mapped;
      });

    let steps: Array<IRStep>;
    if (mark.encodings.steps !== undefined) {
      steps = lowerPathSteps(mark, instance, frame, context);
    } else if (mark.encodings.from === undefined) {
      throw new RetikzPlotError('Instance path requires steps or endpoints');
    } else if ('mark' in mark.encodings.from || 'mark' in mark.encodings.to) {
      if (connection === 'coordinate')
        throw new RetikzPlotError(
          `Path mark "${mark.id ?? context?.markIndex}" cannot use coordinate connection with mark targets`,
        );
      const endpointTarget = (endpoint: IRPlotPathEndpoint, role: string): IRTarget | undefined => {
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
        const mapped = mapEndpoint(endpoint);
        if (!mapped.every(Number.isFinite)) return undefined;
        const projected = frame.projectMappedRoles?.(mapped);
        if (projected == null || !projected.every(Number.isFinite))
          throw new RetikzPlotError('Path endpoint requires valid mapped-role projection');
        return projected;
      };
      const from = endpointTarget(mark.encodings.from, 'from');
      const to = endpointTarget(mark.encodings.to, 'to');
      if (from === undefined || to === undefined) {
        if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
          diagnostics.report({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: from === undefined ? 'from' : 'to',
            row,
            rowIndex: occurrenceIndex,
            message: 'Path endpoint field value is missing or unmappable; datum skipped',
          });
        }
        continue;
      }
      steps = [
        { type: 'step', kind: 'move', to: from },
        { type: 'step', kind: 'line', to },
      ];
    } else {
      const start = mapEndpoint(mark.encodings.from);
      const end = mapEndpoint(mark.encodings.to);
      if (connection !== 'straight' && frame.projectSegment === undefined)
        throw new RetikzPlotError('Coordinate connection requires projectSegment');
      if (!start.every(Number.isFinite) || !end.every(Number.isFinite)) {
        if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
          diagnostics.report({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: !start.every(Number.isFinite) ? 'from' : 'to',
            row,
            rowIndex: occurrenceIndex,
            message: 'Path endpoint field value is missing or unmappable; datum skipped',
          });
        }
        continue;
      }
      const points =
        connection === 'straight'
          ? [frame.projectMappedRoles?.(start), frame.projectMappedRoles?.(end)]
          : frame.projectSegment!(start, end);
      if (!points || points.length < 2 || points.some(point => !point || !point.every(Number.isFinite)))
        throw new RetikzPlotError('Path endpoints require valid mapped-role projection');
      const projected = points.filter((point): point is Position => point != null);
      steps = pointsToSteps(projected, false) ?? [];
    }

    const deliverInstance = (): void => {
      const resolvedLabels = buildGeometryMarkLabels(label, {
        row,
        labelResolver: channelValueOf<IRNodeLabel['text']>(channels, 'label'),
        encodings: mark.encodings.label,
        channels,
      });
      const fill =
        (row === undefined ? undefined : channelValueOf<IRPaintValue>(channels, 'fill')?.(row)) ??
        channelDefaultOf<IRPaintValue>(channels, 'fill');
      const stroke =
        (row === undefined ? undefined : channelValueOf<IRPaintValue>(channels, 'stroke')?.(row)) ??
        channelDefaultOf<IRPaintValue>(channels, 'stroke') ??
        (row === undefined ? undefined : channelValueOf<string>(channels, 'color')?.(row)) ??
        channelDefaultOf<string>(channels, 'color') ??
        DEFAULT_FILL;
      let child: IRPath = {
        type: 'path',
        ...(rotate === undefined ? {} : { rotate }),
        ...(scale === undefined ? {} : { scale }),
        ...(cornerRadius === undefined ? {} : { cornerRadius }),
        ...(marks === undefined ? {} : { marks }),
        ...(arrow === undefined ? {} : { arrow }),
        ...(zIndex === undefined ? {} : { zIndex }),
        ...(animations === undefined ? {} : { animations }),
        ...(paintOnly === undefined ? {} : { paintOnly }),
        ...(pointerEvents === undefined ? {} : { pointerEvents }),
        ...(resolvedLabels === undefined ? {} : { label: resolvedLabels }),
        style: { stroke, ...(fill === undefined ? {} : { fill }), strokeWidth: LINE_STROKE_WIDTH, ...style },
        children: steps,
      };
      const delivered = applyPathChannelDeliveries(child, mark, row, channels);
      if (delivered === null) return;
      child = delivered;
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
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, deliverInstance);
    } else {
      deliverInstance();
    }
  }
  return children.length === 0 ? null : attachMarkLayer({ type: 'scope', children }, mark, context);
};
