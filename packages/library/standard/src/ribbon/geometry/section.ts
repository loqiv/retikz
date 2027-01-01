import { commandArcPointAt, commandArcStart } from '@retikz/core';
import type { ArcPathCommand, LinePathCommand } from '@retikz/core';
import { curve, DEFAULT_EPSILON, lerp, point, RAD_TO_DEG, vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import { ribbonError } from '../shared';
import type { CanonicalRibbon, EndKey, RibbonCap, RibbonEnd } from '../types';
import { leftNormal, sampleSegment, segmentAt } from './spine';
import type { RibbonSpine } from './spine';
import { sectionAxis, splitWidth, widthAt, widthInterval } from './width';
import type { RibbonWidthModel } from './width';

/** 端面求值基底，左右距离始终按骨架前进方向区分 */
type SectionFrame = {
  key: EndKey;
  at: Position;
  tip: Position;
  pullback: number;
  axis: Vector2;
  tangent: Vector2;
  outward: Vector2;
  projection: number;
  crossSection: RibbonWidthModel['crossSection'];
  left: number;
  right: number;
  width: number;
};

/** 沿闭合轮廓绘制的端面，起端从右到左，末端从左到右 */
export type ResolvedEndSection = {
  leftAttachment: Position;
  rightAttachment: Position;
  pullback: number;
  inward: number;
  commands: Array<LinePathCommand | ArcPathCommand>;
  outward: Vector2;
  supportPoint: Position;
};

/** 轮廓和标签共用的几何事实 */
export type RibbonGeometry = {
  spine: RibbonSpine;
  widths: RibbonWidthModel;
  start: ResolvedEndSection;
  end: ResolvedEndSection;
};

type CapByKind = { [K in RibbonCap['kind']]: Extract<RibbonCap, { kind: K }> };

type SectionTable = {
  [K in keyof CapByKind]: (frame: SectionFrame, cap: CapByKind[K]) => ResolvedEndSection;
};

/** 直线上的冗余关键点不截断可用长度，转角或另一段曲线是预算边界 */
const incidentLength = ({ segments }: RibbonSpine, key: EndKey) => {
  const first = key === 'start';
  const step = first ? 1 : -1;
  const index = first ? 0 : segments.length - 1;
  const incident = segments[index].model;
  let length = incident.length;
  if (incident.segment.kind !== 'line') return length;
  const tangent = curve.sampleAt(incident.segment, 0).tangent;
  for (let i = index + step; i >= 0 && i < segments.length; i += step) {
    const { model } = segments[i];
    if (model.segment.kind !== 'line') break;
    const next = curve.sampleAt(model.segment, 0).tangent;
    if (vector2.dot(tangent, next) <= 0 || Math.abs(vector2.cross(tangent, next)) > DEFAULT_EPSILON) break;
    length += model.length;
  }
  return length;
};

/** 简写只能定位至 cap 本身，内凹圆弧的限制以拱高计 */
const penetrationError = (key: EndKey, { cap, shorthand }: RibbonEnd, maximum: number) => {
  const path = [key, 'cap'];
  if (!shorthand) {
    switch (cap.kind) {
      case 'arrow':
        path.push('length');
        break;
      case 'chevron':
        path.push('depth');
        break;
      case 'arc':
        path.push('bulge' in cap ? 'bulge' : 'radius');
        break;
    }
  }
  return ribbonError(
    path,
    `The cap must fit within the incident ribbon without crossing its edges. Maximum available spine length for inward depth: ${maximum}.`,
  );
};

const arrowLength = (cap: CapByKind['arrow'], width: number) =>
  cap.length ?? (width === 0 ? 0 : Math.max(width * 0.8, 8));

/** 先在裁切后的骨架上求接点，再用截口投影统一修正各类断面的法向厚度 */
const sectionFrame = (
  key: EndKey,
  ribbon: CanonicalRibbon,
  spine: RibbonSpine,
  widths: RibbonWidthModel,
): SectionFrame => {
  const first = key === 'start';
  const { cap, direction } = ribbon[key];
  const endpoint = ribbon.points[first ? 0 : ribbon.points.length - 1].position;
  const endpointWidth = widthAt(widths, first ? 0 : spine.length);
  const pullback = cap.kind === 'arrow' && cap.tip === 'align' ? arrowLength(cap, endpointWidth) : 0;
  if (pullback > 0) {
    const maximum = incidentLength(spine, key);
    if (pullback > maximum) throw penetrationError(key, ribbon[key], maximum);
  }
  const distance = first ? pullback : spine.length - pullback;
  const { point: base, tangent } = sampleSegment(segmentAt(spine, distance), distance);
  const cut = first ? spine.startAxis : spine.endAxis;
  let tip = endpoint;
  if (widths.align !== 'center' && endpointWidth > 0) {
    const endpointDistance = first ? 0 : spine.length;
    const endpointTangent = sampleSegment(segmentAt(spine, endpointDistance), endpointDistance).tangent;
    const endpointProjection = widths.crossSection === 'normal' ? Math.abs(vector2.cross(cut, endpointTangent)) : 1;
    const endSplit = splitWidth(widths, endpointWidth / endpointProjection);
    tip = point.along(endpoint, cut, (endSplit.left - endSplit.right) / 2);
  }
  const axis =
    widths.crossSection === 'section' || (pullback > 0 && direction === 'auto')
      ? sectionAxis(spine, widths, distance, tangent)
      : cut;
  // 结点默认取右极限。末端箭头裁掉右侧区间时，箭底必须沿用左侧带宽。
  let width = endpointWidth;
  if (pullback > 0) {
    const interval = widthInterval(widths, distance);
    const tolerance = Math.max(DEFAULT_EPSILON, spine.length * 1e-12);
    const leftLimit =
      !first &&
      widths.interpolation === 'step' &&
      interval > 0 &&
      Math.abs(widths.knots[interval].distance - distance) <= tolerance;
    width = widthAt(widths, distance, leftLimit ? interval - 1 : interval);
  }
  const outward = first ? leftNormal(axis) : vector2.normal(axis);
  const projection = widths.crossSection === 'normal' ? Math.abs(vector2.cross(axis, tangent)) : 1;
  const split = splitWidth(widths, width / projection);
  const baseCenter = point.along(pullback ? base : endpoint, axis, (split.left - split.right) / 2);
  if (projection <= DEFAULT_EPSILON || (pullback > 0 && vector2.dot(vector2.sub(tip, baseCenter), outward) <= 0)) {
    throw penetrationError(key, ribbon[key], incidentLength(spine, key));
  }
  return {
    key,
    at: pullback ? base : endpoint,
    tip,
    pullback,
    axis,
    tangent,
    outward,
    projection,
    crossSection: widths.crossSection,
    width,
    ...split,
  };
};

/** 把端面所有顶点和弧上内部极值投影到同一支撑线上 */
const finishSection = (
  frame: SectionFrame,
  { from, to }: { from: Position; to: Position },
  commands: ResolvedEndSection['commands'],
  inward = frame.pullback,
): ResolvedEndSection => {
  const { key, outward } = frame;
  let support = vector2.dot(from, outward);
  let first = from;
  let last = from;
  for (const command of commands) {
    let candidate = command.kind === 'line' ? command.to : commandArcPointAt(command, command.endAngle);
    let projection = vector2.dot(candidate, outward);
    if (command.kind === 'arc') {
      const { max } = curve.projectedRange(
        {
          kind: 'arc',
          center: command.center,
          radius: command.radius,
          startAngleDeg: command.startAngle,
          endAngleDeg: command.endAngle,
        },
        outward,
      );
      if (max > Math.max(support, projection) + DEFAULT_EPSILON) {
        candidate = point.along(command.center, outward, command.radius);
        projection = max;
      }
    }
    if (projection > support + DEFAULT_EPSILON) first = candidate;
    if (projection >= support - DEFAULT_EPSILON) last = candidate;
    support = Math.max(support, projection);
  }
  // 平面或凹口有多个等高接点时取支撑线中点，单一极值保留真实切点
  const supportPoint = lerp(first, last, 0.5);
  return {
    leftAttachment: key === 'start' ? to : from,
    rightAttachment: key === 'start' ? from : to,
    commands,
    pullback: frame.pullback,
    inward,
    outward,
    supportPoint,
  };
};

const chordEnds = ({ key, at, axis, left, right }: SectionFrame) => {
  const a = point.along(at, axis, left);
  const b = point.against(at, axis, right);
  return key === 'start' ? { from: b, to: a } : { from: a, to: b };
};

const line = (to: Position): LinePathCommand => ({ kind: 'line', to });

const flatSection = (frame: SectionFrame): ResolvedEndSection => {
  const ends = chordEnds(frame);
  return finishSection(frame, ends, [line(ends.to)]);
};

/** 通过有符号拱高统一表达外凸、内凹、半圆及优弧 */
const bowedSection = (frame: SectionFrame, height: number): ResolvedEndSection => {
  if (height === 0 || frame.width === 0) return flatSection(frame);
  const { from, to } = chordEnds(frame);
  const half = point.distance(from, to) / 2;
  if (Math.abs(height) <= 1e-6 * (2 * half)) return flatSection(frame);
  const shift = (height - (half * half) / height) / 2;
  const center = point.along(lerp(from, to, 0.5), frame.outward, shift);
  const startAngle = vector2.toAngleDegrees(vector2.sub(from, center));
  const direction = vector2.cross(vector2.sub(from, to), frame.outward) < 0 ? -1 : 1;
  const endAngle = startAngle + direction * 4 * Math.atan(height / half) * RAD_TO_DEG;
  const arc: ArcPathCommand = { kind: 'arc', center, radius: Math.abs(height - shift), startAngle, endAngle };
  // 极浅圆弧的圆心可能很远，用 Core 实际弧端点消除消减误差造成的意外 move
  const start = commandArcStart(arc);
  const end = commandArcPointAt(arc, endAngle);
  return finishSection(
    frame,
    {
      from: point.distance(from, start) <= DEFAULT_EPSILON ? from : start,
      to: point.distance(to, end) <= DEFAULT_EPSILON ? to : end,
    },
    [arc],
    Math.max(0, -height),
  );
};

const arcSection: SectionTable['arc'] = (frame, cap) => {
  if ('bulge' in cap) return bowedSection(frame, cap.bulge);
  if ('radius' in cap) {
    const { radius, bend, sweep } = cap;
    const { from, to } = chordEnds(frame);
    const half = point.distance(from, to) / 2;
    if (half === 0) throw ribbonError([frame.key, 'cap'], 'A radius cap requires two distinct attachments.');
    if (radius < half - DEFAULT_EPSILON) {
      throw ribbonError([frame.key, 'cap', 'radius'], `The cap radius must be at least ${half}.`);
    }
    const offset = Math.sqrt(Math.max(0, (radius - half) * (radius + half)));
    const height = sweep === 'short' ? (half * half) / (radius + offset) : radius + offset;
    return bowedSection(frame, bend === 'inward' ? -height : height);
  }

  if (frame.width === 0) return flatSection(frame);
  const { center } = cap;
  const radial = vector2.sub(frame.at, center);
  const radius = vector2.length(radial);
  const angle = vector2.toAngleDegrees(radial);
  const degrees = (vector2.cross(radial, frame.axis) < 0 ? -1 : 1) * RAD_TO_DEG;
  // 圆心弧接点沿圆切线展开；法向模式按圆切线与骨架切线的夹角投影，避免借用不同方向的截口轴
  const circleTangent = vector2.normalize(vector2.normal(radial));
  const circleProjection = frame.crossSection === 'normal' ? Math.abs(vector2.cross(circleTangent, frame.tangent)) : 1;
  if (circleProjection <= DEFAULT_EPSILON) {
    throw ribbonError([frame.key, 'cap', 'center'], 'The centered arc tangent must not be parallel to the spine.');
  }
  const scale = frame.projection / circleProjection;
  const offsetAngle = (offset: number) => {
    const projected = offset * scale;
    const ratio = projected / radius;
    if (circleProjection >= 1 - DEFAULT_EPSILON) return ratio * degrees;
    if (ratio > 1 + DEFAULT_EPSILON)
      throw ribbonError([frame.key, 'cap', 'center'], 'The circle is too small for the projected cut width.');
    return Math.asin(Math.min(1, ratio)) * degrees;
  };
  const left = angle + offsetAngle(frame.left);
  const right = angle - offsetAngle(frame.right);
  const arc: ArcPathCommand = {
    kind: 'arc',
    center,
    radius,
    startAngle: frame.key === 'start' ? right : left,
    endAngle: frame.key === 'start' ? left : right,
  };
  return finishSection(frame, { from: commandArcStart(arc), to: commandArcPointAt(arc, arc.endAngle) }, [arc]);
};

const arrowSection: SectionTable['arrow'] = (frame, cap) => {
  const ends = chordEnds(frame);
  const { from, to } = ends;
  const base = lerp(from, to, 0.5);
  const tip = cap.tip === 'align' ? frame.tip : point.along(base, frame.outward, arrowLength(cap, frame.width));
  const halfWing = (cap.wing ?? (frame.left + frame.right) * 1.6) / 2;
  const side = frame.key === 'start' ? -halfWing : halfWing;
  return finishSection(frame, ends, [
    line(point.along(base, frame.axis, side)),
    line(tip),
    line(point.against(base, frame.axis, side)),
    line(to),
  ]);
};

const sections: SectionTable = {
  flat: flatSection,
  round: frame => bowedSection(frame, (frame.left + frame.right) / 2),
  square: (frame, cap) => {
    if (frame.width === 0) return flatSection(frame);
    const { from, to } = chordEnds(frame);
    const length = cap.length ?? frame.width / 2;
    return finishSection(frame, { from, to }, [
      line(point.along(from, frame.outward, length)),
      line(point.along(to, frame.outward, length)),
      line(to),
    ]);
  },
  arc: arcSection,
  arrow: arrowSection,
  chevron: (frame, cap) => {
    if (frame.width === 0) return flatSection(frame);
    const { from, to } = chordEnds(frame);
    const depth = cap.depth ?? frame.width * 0.35;
    const notch = point.against(lerp(from, to, 0.5), frame.outward, depth);
    return finishSection(frame, { from, to }, [line(notch), line(to)], depth);
  },
};

const evaluateSection = <K extends keyof CapByKind>(frame: SectionFrame, cap: CapByKind[K] & { kind: K }) => {
  const kind: K = cap.kind;
  return sections[kind](frame, cap);
};

/** 轮廓求交失败时同时给出该端可用的弧长上限 */
export const crossingError = (key: EndKey, end: RibbonEnd, geometry: RibbonGeometry) => {
  const { spine } = geometry;
  const remaining = spine.length - geometry[key === 'start' ? 'end' : 'start'].inward;
  return penetrationError(key, end, Math.min(incidentLength(spine, key), remaining));
};

/** 两端共用同一段可用长度，分别检查入射段长度和剩余总长 */
export const buildSections = (
  ribbon: CanonicalRibbon,
  spine: RibbonSpine,
  widths: RibbonWidthModel,
): RibbonGeometry => {
  const start = evaluateSection(sectionFrame('start', ribbon, spine, widths), ribbon.start.cap);
  const end = evaluateSection(sectionFrame('end', ribbon, spine, widths), ribbon.end.cap);
  let remaining = spine.length;
  for (const key of ['start', 'end'] as const) {
    const { inward } = key === 'start' ? start : end;
    if (inward === 0) continue;
    const maximum = Math.min(incidentLength(spine, key), remaining);
    if (inward > maximum) throw penetrationError(key, ribbon[key], maximum);
    remaining -= inward;
  }
  return { spine, widths, start, end };
};
