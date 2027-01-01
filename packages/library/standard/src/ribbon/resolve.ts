import type { IRPathStyle } from '@retikz/core';
import { point } from '@retikz/math';
import type { Position } from '@retikz/math';

import { RibbonWidthInterpolation } from './constants';
import type { RibbonSegmentCurve } from './constants';
import { ribbonError, unitDirection } from './shared';
import type { CanonicalRibbon, ParsedRibbon, RibbonConnection, RibbonEnd, RibbonKnot, RibbonLabel } from './types';

type ParsedEndpoint = ParsedRibbon['start'] | ParsedRibbon['end'];

const resolveEnd = (input: ParsedEndpoint): RibbonEnd => {
  if (Array.isArray(input)) return { direction: 'auto', cap: { kind: 'flat' }, shorthand: true, tuple: true };
  const { cap, direction } = input;
  if (typeof cap !== 'string') return { cap, direction, shorthand: false, tuple: false };
  return {
    direction,
    shorthand: true,
    tuple: false,
    cap: cap === 'arrow' ? { kind: cap, tip: 'align' } : { kind: cap },
  };
};

const resolveKnot = (input: ParsedEndpoint | NonNullable<ParsedRibbon['via']>[number]): RibbonKnot =>
  Array.isArray(input)
    ? { position: input }
    : {
        position: input.position,
        width: input.width,
        tangent: input.tangent === undefined ? undefined : unitDirection(input.tangent),
      };

const resolveConnection = (
  source: ParsedRibbon,
  local?: { curve?: RibbonSegmentCurve; tension?: number },
  focus?: Position,
): RibbonConnection => {
  const kind = local?.curve ?? source.curve;
  const tension = local?.tension ?? source.tension;
  switch (kind) {
    case 'line':
    case 'arc':
      return { kind };
    case 's-curve':
    case 'smooth':
      return { kind, tension: tension ?? (kind === 'smooth' ? 1 : 0.5) };
    case 'chord': {
      if (!focus) throw ribbonError(['focus'], 'A chord requires a focus or two caps with the same circle center.');
      const tensionSource =
        local?.tension !== undefined ? 'local' : source.tension !== undefined ? 'global' : undefined;
      return { kind, focus, tension: tension ?? 2 / 3, tensionSource };
    }
  }
};

/** 展开骨架和断面简写，先检查所有不依赖弧长的跨字段约束 */
export const resolveRibbon = (
  source: ParsedRibbon,
  defaults?: IRPathStyle,
): { ribbon: CanonicalRibbon; labels: Array<RibbonLabel> } => {
  const { align, crossSection, label, style, strokeSides, rotate, scale } = source;
  const fallbackWidth = typeof source.width === 'number' ? source.width : source.width.value;
  const widthStops = typeof source.width === 'number' ? undefined : source.width.stops;
  const widthInterpolation =
    typeof source.width === 'number' ? RibbonWidthInterpolation.Smooth : source.width.interpolation;
  const start = resolveEnd(source.start);
  const end = resolveEnd(source.end);
  const focus =
    source.focus ??
    (start.cap.kind === 'arc' &&
    'center' in start.cap &&
    end.cap.kind === 'arc' &&
    'center' in end.cap &&
    point.isEqual(start.cap.center, end.cap.center)
      ? start.cap.center
      : undefined);

  const waypoints = source.via;
  const waypointCount = waypoints?.length ?? 0;
  const points: Array<RibbonKnot> = [resolveKnot(source.start)];
  const connections: Array<RibbonConnection> = [];

  for (let i = 0; i <= waypointCount; i++) {
    const isEnd = i === waypointCount;
    const input = isEnd ? source.end : waypoints![i];
    const knot = resolveKnot(input);
    if (point.isEqual(points[i].position, knot.position)) {
      if (i === 0) {
        let allEqual = true;
        for (let j = 1; j <= waypointCount; j++) {
          const next = j === waypointCount ? source.end : waypoints![j];
          if (!point.isEqual(Array.isArray(next) ? next : next.position, knot.position)) {
            allEqual = false;
            break;
          }
        }
        if (allEqual) throw ribbonError(['end'], 'The ribbon spine must have positive length.');
      }
      throw ribbonError(isEnd ? ['end'] : ['via', i], 'Consecutive ribbon points must be distinct.');
    }
    connections.push(resolveConnection(source, Array.isArray(input) ? undefined : input, focus));
    points.push(knot);
  }

  const first = points[0];
  const last = points[points.length - 1];
  const firstStop = widthStops?.at(0);
  const lastStop = widthStops?.at(-1);
  first.width = firstStop?.offset === 0 ? firstStop.width : (first.width ?? fallbackWidth);
  last.width = lastStop?.offset === 1 ? lastStop.width : (last.width ?? fallbackWidth);

  const labels = label === undefined ? [] : Array.isArray(label) ? label : [label];
  for (const [index, { position }] of labels.entries()) {
    if (typeof position === 'object' && position.segment >= connections.length) {
      const path = Array.isArray(label) ? ['label', index] : ['label'];
      throw ribbonError([...path, 'position', 'segment'], `Expected a segment index below ${connections.length}.`);
    }
  }
  const masterColor = style?.color ?? defaults?.color;
  const fill = style?.fill ?? defaults?.fill ?? style?.color ?? '$color.foreground.subtle';
  const stroke = style?.stroke ?? defaults?.stroke ?? 'none';
  return {
    ribbon: {
      points,
      connections,
      start,
      end,
      widthStops,
      align,
      crossSection,
      widthInterpolation,
      strokeSides,
      style: { ...style, color: masterColor, fill, stroke },
      rotate,
      scale: typeof scale === 'number' ? { x: scale, y: scale } : scale,
    },
    labels,
  };
};
