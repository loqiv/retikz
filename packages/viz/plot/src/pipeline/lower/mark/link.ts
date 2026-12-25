import type { IRChild, IRPath, IRStep, IRTarget } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { IRRibbonWidth } from '@retikz/extension';
import type { Vector2 } from '@retikz/math';

import type { MarkChannels, MarkInstance } from '../../../contract';
import { getChannelValueEvaluator, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotLinkMark } from '../../../schemas';
import { LinkMarkKind } from '../../../schemas';
import type { CompiledLinkEndpoint, CompiledLinkMark } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import { pathCommandsToSteps } from '../path-commands';
import type { CoreMarkLoweringContext } from '../types';
import { createLinkStepsLowerer } from './link-steps';
import {
  applyPathChannelDeliveries,
  attachMarkAnchor,
  attachMarkLayer,
  buildGeometryMarkLabels,
  buildMarkInheritedMeta,
  decorateDatum,
  DEFAULT_FILL,
  LINE_STROKE_WIDTH,
  mergeDatumEffectiveMeta,
  pickPathHostProperties,
  pickPathStyleProperties,
} from './shared';

const ZERO_OFFSET: Vector2 = [0, 0];

type SplitLinkInstanceProperties = {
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
      host: pickPathHostProperties(properties, false),
      label: properties.label,
      style,
    };
  }
  return {
    host: pickPathHostProperties(properties, true),
    label: properties.label,
    marks: properties.marks,
    arrow: properties.arrow,
    style,
  };
};

/** 将已编译的链接图元下沉为 Core IR 路径或丝带图层 Scope，并按最终路径首条 `move` 正向推送定位事实 */
export const lowerCompiledLinkMark = (
  compiled: CompiledLinkMark,
  channels: MarkChannels,
  context?: CoreMarkLoweringContext,
): IRChild | null => {
  const { mark } = compiled;
  const children: Array<IRChild> = [];
  const deliveries = context?.deliveries;
  const diagnostics = context?.diagnostics;
  const locationCollector = context?.locationCollector;
  const offset = context?.offset ?? ZERO_OFFSET;
  const markLayerMeta = locationCollector !== undefined ? buildMarkInheritedMeta(mark, context) : undefined;
  const { host, label, marks, arrow, style } = splitLinkInstanceProperties(mark.properties);

  const fillResolver = getChannelValueEvaluator(channels, 'fill');
  const fillDefault = mark.properties?.fill;
  const strokeResolver = getChannelValueEvaluator(channels, 'stroke');
  const strokeDefault = mark.properties?.stroke;
  const colorResolver = getChannelValueEvaluator(channels, 'color');
  const colorDefault = mark.properties?.color ?? channels.defaultColor;

  const isRibbon = mark.properties?.kind === LinkMarkKind.Ribbon;
  const ribbonOptions = mark.properties?.kind === LinkMarkKind.Ribbon ? mark.properties.ribbon : undefined;
  const ribbonSourceWidth = ribbonOptions?.width;
  const ribbonWidthResolver = isRibbon ? getChannelValueEvaluator(channels, 'ribbon.width') : undefined;
  const ribbonEndWidthResolver = isRibbon ? getChannelValueEvaluator(channels, 'ribbon.endWidth') : undefined;

  const evaluateRibbonWidth = (row: DataRecord | undefined): IRRibbonWidth | null => {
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

  const buildEndpointTarget = (
    endpoint: CompiledLinkEndpoint,
    role: string,
    instance: MarkInstance,
  ): IRTarget | undefined => {
    if (endpoint.kind === 'mark') {
      if (context?.targets === undefined) throw new RetikzPlotError('Mark target resolution requires a plot view');
      return context.targets.reference(endpoint.reference, instance, {
        markType: mark.type,
        markId: mark.id,
        markIndex: context.markIndex,
        role,
        ...(instance.kind === 'row'
          ? { kind: 'row', transformedIndex: instance.transformedIndex }
          : { kind: 'single' }),
      });
    }
    if (endpoint.kind === 'missing') return undefined;
    return [endpoint.position[0], endpoint.position[1]];
  };

  const emitPathInstance = (
    instance: MarkInstance,
    occurrenceIndex: number | undefined,
    steps: Array<IRStep>,
  ): void => {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const emitInstance = (): void => {
      // Ribbon 无有效宽度时直接跳过，避免对未发射实例求值标签与视觉通道而泄漏诊断或副作用
      const ribbonWidth = isRibbon ? evaluateRibbonWidth(row) : undefined;
      if (isRibbon && ribbonWidth === null) return;

      const resolvedLabels = buildGeometryMarkLabels(label, {
        mark,
        row,
        encodings: mark.encodings.label,
        channels,
        deliveries,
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
        child = {
          type: 'path',
          kind: 'ribbon',
          kindOptions: {
            ...ribbonOptions,
            width: ribbonWidth!,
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
      applyPathChannelDeliveries(child, mark, row, deliveries);
      if (instance.kind === 'row') {
        child = decorateDatum(
          child,
          { row: instance.row, transformedIndex: instance.transformedIndex, markType: mark.type },
          context?.provenance,
        );
      }
      const anchored = attachMarkAnchor(child, mark, instance, context);

      if (
        locationCollector !== undefined &&
        markLayerMeta !== undefined &&
        instance.kind === 'row' &&
        context?.provenance?.context.datumProvenance === true
      ) {
        // 仅检查最终路径首条 `move` 是否为数组坐标（符号目标首 `move` 不跳查后续数组 `move`）
        const firstMove = anchored.children.find(step => step.kind === 'move');
        if (firstMove !== undefined && Array.isArray(firstMove.to)) {
          locationCollector.recordDatumFact({
            position: [firstMove.to[0] + offset[0], firstMove.to[1] + offset[1]],
            meta: mergeDatumEffectiveMeta(markLayerMeta, anchored.meta, context.scopeContext),
            ...(anchored.id === undefined ? {} : { id: anchored.id }),
            transformedIndex: instance.transformedIndex,
            markIndex: compiled.markIndex,
          });
        }
      }

      children.push(anchored);
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, emitInstance);
    } else {
      emitInstance();
    }
  };

  if (compiled.mode === 'steps') {
    const lowerSteps = createLinkStepsLowerer(mark, compiled.frame, context);
    for (const item of compiled.items) {
      emitPathInstance(item.instance, item.occurrenceIndex, lowerSteps(item.instance));
    }
  } else if (compiled.mode === 'endpoints') {
    for (const item of compiled.items) {
      // 始终先解析两端符号目标再判断坐标缺失，避免缺失坐标吞掉未知目标 key 错误
      const from = buildEndpointTarget(item.from, 'from', item.instance);
      const to = buildEndpointTarget(item.to, 'to', item.instance);
      if (from === undefined || to === undefined) {
        if (item.instance.kind === 'row' && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
          diagnostics.report({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: from === undefined ? 'from' : 'to',
            row: item.instance.row,
            rowIndex: item.occurrenceIndex,
            message: 'Link endpoint field value is missing or unmappable; datum skipped',
          });
        }
        continue;
      }
      emitPathInstance(item.instance, item.occurrenceIndex, [
        { type: 'step', kind: 'move', to: from },
        { type: 'step', kind: 'line', to },
      ]);
    }
  } else {
    for (const item of compiled.items) {
      const lowered = pathCommandsToSteps(item.commands, isRibbon ? { standaloneFullArc: false } : undefined);
      if (lowered === null) {
        throw new RetikzPlotError('Link endpoints require valid mapped-role projection');
      }
      emitPathInstance(item.instance, item.occurrenceIndex, lowered);
    }
  }

  return children.length === 0 ? null : attachMarkLayer({ type: 'scope', children }, mark, context);
};
