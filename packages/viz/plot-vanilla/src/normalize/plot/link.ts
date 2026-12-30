import { AxisLineTargetSchema } from '@retikz/core';
import type { IRPlotLinkMark, IRPlotLinkStep } from '@retikz/plot';
import { LinkMarkKind } from '@retikz/plot';
import { DrawWay, normalizePathArrow, parseTargetSugar, parseWayWithTargets } from '@retikz/vanilla';

import { RetikzPlotVanillaError } from '../../error';
import type { InputPlotLinkMark } from './input-marks';

/**
 * 将连接图元的编写简写（`way`、`children`、`arrow`）归一化为可持久化的连接步骤与属性
 * @param input 连接图元编写输入
 * @returns 不含 `type` 字段的规范 `IRPlotLinkMark` 结构
 * @throws {RetikzPlotVanillaError} 几何来源不唯一、显式步骤与连接/投影配置冲突、带状连接使用箭头简写或解析失败时抛出
 */
export const normalizePlotLinkMark = (input: InputPlotLinkMark): Omit<IRPlotLinkMark, 'type'> => {
  const { way, children, arrow, encodings, properties } = input;
  if (properties?.kind === LinkMarkKind.Ribbon && arrow !== undefined)
    throw new RetikzPlotVanillaError('Ribbon links cannot use arrow shorthand');
  const hasSourceGeometry =
    encodings !== undefined && ('steps' in encodings || 'from' in encodings || 'to' in encodings);
  if (Number(way !== undefined) + Number(children !== undefined) + Number(hasSourceGeometry) !== 1)
    throw new RetikzPlotVanillaError('Link requires exactly one of way, children, steps, or from/to');
  if (way !== undefined || children !== undefined || 'steps' in encodings) {
    if (properties !== undefined) {
      for (const field of ['projection', 'projectionOptions'] as const) {
        if (properties[field] !== undefined) throw new RetikzPlotVanillaError(`Explicit steps cannot use ${field}`);
      }
    }
  }
  if (
    way === undefined &&
    children === undefined &&
    arrow === undefined &&
    !('way' in input) &&
    !('children' in input) &&
    !('arrow' in input) &&
    !('resolveLabel' in input)
  ) {
    return input;
  }
  const {
    way: _way,
    children: _children,
    arrow: _arrow,
    encodings: _encodings,
    properties: _properties,
    resolveLabel: _resolveLabel,
    ...rest
  } = input;
  void _way;
  void _children;
  void _arrow;
  void _encodings;
  void _properties;
  void _resolveLabel;
  let steps: Array<IRPlotLinkStep> | undefined = children;
  try {
    if (way !== undefined)
      steps = parseWayWithTargets(way, {
        target: value => {
          if (typeof value === 'string') return parseTargetSugar(value);
          if ('type' in value && 'position' in value)
            return value.type === DrawWay.Accumulate
              ? { relativeAccumulate: value.position }
              : { relative: value.position };
          return value;
        },
        control: value => value,
        axisTarget: value => (typeof value !== 'string' ? value : AxisLineTargetSchema.parse(parseTargetSugar(value))),
      }).map(({ type: _type, ...step }) => step);
    const normalizedArrow = normalizePathArrow(arrow);
    return {
      ...rest,
      encodings: (steps === undefined ? encodings : { ...encodings, steps }) as IRPlotLinkMark['encodings'],
      ...(properties === undefined && normalizedArrow === undefined
        ? {}
        : {
            properties: {
              ...properties,
              ...(normalizedArrow === undefined ? {} : { arrow: normalizedArrow }),
            },
          }),
    };
  } catch (cause) {
    throw new RetikzPlotVanillaError('Unable to normalize Plot link construction', { cause });
  }
};
