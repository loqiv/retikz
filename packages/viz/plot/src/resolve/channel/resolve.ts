import type { IRGraphicStyle, IRTextBlock } from '@retikz/core';
import type { DataView } from '@retikz/data';
import { createDataView, readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  ChannelBindingContext,
  ChannelResolution,
  ChannelScaleDescriptor,
  ChannelValueEvaluator,
} from '../../contract';
import { getChannelField, getChannelScale } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import type { MarkCoreHost } from '../../providers';
import { BUILTIN_LABEL_CHANNELS_BY_HOST } from '../../providers';
import type { IRPlotChannel, IRPlotLabelEncoding, IRPlotMark, IRPlotScaleOperation } from '../../schemas';
import { isBuiltinChannelName, PlotMark } from '../../schemas';
import {
  collectLabelEncodingBindings,
  collectMarkEncodingBindings,
  expandLabelEntries,
  getUnencodedMarkProperty,
  resolveMarkOperation,
} from '../mark';
import { reportChannelRowFailure } from './diagnostics';
import { createChannelMappingCapabilities } from './mapping';
import { createLabelTextEvaluator } from './text';
import type {
  ChannelResolveContext,
  LabelChannelEvaluator,
  MarkChannelResolution,
  MarkLabelChannelEvaluators,
} from './types';

/** 节点类图元（point / interval）内置图元级通道集合 */
const BUILTIN_NODE_MARK_CHANNELS: ReadonlySet<string> = new Set([
  'color',
  'fill',
  'stroke',
  'opacity',
  'opacity.fill',
  'opacity.stroke',
  'strokeWidth',
  'zIndex',
  'dashPattern',
  'rotate',
  'textColor',
  'dashed',
  'size',
  'shape',
]);

/** 路径类图元（path / link）内置图元级通道集合 */
const BUILTIN_PATH_MARK_CHANNELS: ReadonlySet<string> = new Set([
  'color',
  'fill',
  'stroke',
  'opacity',
  'opacity.fill',
  'opacity.stroke',
  'strokeWidth',
  'zIndex',
  'dashPattern',
  'ribbon.width',
  'ribbon.endWidth',
]);

/** 节点标签宿主（nodeLabel）允许的内置标签通道集合 */
const BUILTIN_NODE_LABEL_CHANNELS: ReadonlySet<string> = new Set([
  'font.size',
  'font.weight',
  'position',
  'placement',
  'rotate',
  'opacity',
  'textColor',
]);

/** 路径标签宿主（pathLabel）允许的内置标签通道集合 */
const BUILTIN_PATH_LABEL_CHANNELS: ReadonlySet<string> = new Set([
  'font.size',
  'font.weight',
  'position',
  'opacity',
  'textColor',
]);

/** 按通道名查找坐标系声明的伴生单元投影通道及其所属坐标系 */
export const findCoordinateCellChannel = (
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition> | undefined,
  channel: string,
): Readonly<{ ownerCoordinate: string; definition: AnyChannelDefinition }> | undefined => {
  for (const coordinateDefinition of coordinates?.values() ?? []) {
    for (const definition of Object.values(coordinateDefinition.projection?.cellChannels ?? {})) {
      if (definition.channel === channel) {
        return { ownerCoordinate: coordinateDefinition.type, definition };
      }
    }
  }
  return undefined;
};

/** 校验坐标系伴生单元投影通道不与内置保留名、自定义通道或其他坐标系伴生通道重名 */
export const validateCoordinateCellChannelCollisions = (
  channelRegistry: ReadonlyMap<string, AnyChannelDefinition>,
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition>,
): void => {
  const seen = new Set<string>();
  for (const coordinateDefinition of coordinates.values()) {
    for (const def of Object.values(coordinateDefinition.projection?.cellChannels ?? {})) {
      if (isBuiltinChannelName(def.channel)) {
        throw new RetikzPlotError(`plot: custom channel "${def.channel}" collides with a built-in channel name`, {
          code: RetikzPlotErrorCode.ProviderDuplicate,
          details: { providerKey: def.channel, channel: def.channel },
        });
      }
      if (seen.has(def.channel) || channelRegistry.has(def.channel)) {
        throw new RetikzPlotError(`plot: duplicate custom channel registration: "${def.channel}"`, {
          code: RetikzPlotErrorCode.ProviderDuplicate,
          details: { providerKey: def.channel, channel: def.channel },
        });
      }
      seen.add(def.channel);
    }
  }
};

const listAvailableCustomChannels = (
  channelRegistry: ReadonlyMap<string, AnyChannelDefinition>,
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition> | undefined,
): Array<string> => {
  const names = new Set<string>();
  for (const name of channelRegistry.keys()) {
    if (!isBuiltinChannelName(name)) names.add(name);
  }
  for (const coordinateDefinition of coordinates?.values() ?? []) {
    for (const def of Object.values(coordinateDefinition.projection?.cellChannels ?? {})) {
      names.add(def.channel);
    }
  }
  return [...names].sort();
};

const assertCustomMarkChannels = (
  mark: IRPlotMark,
  supportsCellProjection: boolean,
  channelRegistry: ReadonlyMap<string, AnyChannelDefinition>,
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition> | undefined,
  coordinateType: string | undefined,
): void => {
  const customChannels = mark.encodings?.channels;
  if (customChannels === undefined) return;

  for (const channel of Object.keys(customChannels)) {
    if (isBuiltinChannelName(channel)) {
      throw new RetikzPlotError(
        `plot: built-in channel "${channel}" must be declared directly on mark.encodings, not under encodings.channels`,
        {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel },
        },
      );
    }
    const cellChannel = findCoordinateCellChannel(coordinates, channel);
    if (cellChannel !== undefined) {
      if (coordinateType !== undefined && cellChannel.ownerCoordinate !== coordinateType) {
        throw new RetikzPlotError(
          `plot: channel "${channel}" is only supported under "${cellChannel.ownerCoordinate}" coordinate`,
          {
            code: RetikzPlotErrorCode.ChannelInvalid,
            details: { channel, expected: cellChannel.ownerCoordinate, received: coordinateType },
          },
        );
      }
      if (!supportsCellProjection) {
        throw new RetikzPlotError(`plot: channel "${channel}" is only supported on interval marks`, {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel, expected: 'interval' },
        });
      }
      continue;
    }
    if (!channelRegistry.has(channel)) {
      throw new RetikzPlotError(`plot: channel "${channel}" is not registered`, {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: {
          providerKey: channel,
          channel,
          available: listAvailableCustomChannels(channelRegistry, coordinates),
        },
      });
    }
  }
};

const assertCustomLabelChannels = (
  mark: IRPlotMark,
  labelIndex: number,
  labelChannels: Readonly<Record<string, unknown>>,
  channelRegistry: ReadonlyMap<string, AnyChannelDefinition>,
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition> | undefined,
): void => {
  for (const target of Object.keys(labelChannels)) {
    if (isBuiltinChannelName(target)) {
      throw new RetikzPlotError(
        `Mark "${mark.id ?? mark.type}" label[${labelIndex}].channels.${target}: built-in label channel must be declared directly on label, not under label.channels`,
        {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel: `label.${target}` },
        },
      );
    }
    if (findCoordinateCellChannel(coordinates, target) !== undefined) {
      throw new RetikzPlotError(
        `Mark "${mark.id ?? mark.type}" label[${labelIndex}].channels.${target}: coordinate cell projection channel "${target}" is only supported on mark encodings.channels, not label.channels`,
        {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel: `label.${target}`, expected: 'mark' },
        },
      );
    }
    if (!channelRegistry.has(target)) {
      throw new RetikzPlotError(
        `Mark "${mark.id ?? mark.type}" label[${labelIndex}].${target}: label channel is not registered`,
        {
          code: RetikzPlotErrorCode.ProviderUnknown,
          details: {
            channel: `label.${target}`,
            providerKey: target,
            available: listAvailableCustomChannels(channelRegistry, coordinates),
          },
        },
      );
    }
  }
};

/** 声明级通道准入校验：独立于分面面板生成与图例收集，保证 0 面板分面下的非法自定义通道绑定仍快速报错 */
export const validateMarkChannelDeclarations = (
  mark: IRPlotMark,
  channelRegistry: ReadonlyMap<string, AnyChannelDefinition>,
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition> | undefined,
  coordinateType: string | undefined,
): void => {
  assertCustomMarkChannels(mark, mark.type === 'interval', channelRegistry, coordinates, coordinateType);
  for (const [index, label] of expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label).entries()) {
    if ('channels' in label && label.channels !== undefined) {
      assertCustomLabelChannels(mark, index, label.channels, channelRegistry, coordinates);
    }
  }
};

const createTextFieldEvaluator = (
  context: ChannelResolveContext,
  options: {
    channel: string;
    labelIndex?: number;
    field?: string;
    fixedText?: IRTextBlock;
    displayFormat?: string;
    runtime?: NonNullable<ChannelResolveContext['resolveLabel']>[string];
  },
): ChannelValueEvaluator<IRTextBlock> | undefined => {
  const { field, fixedText, displayFormat, runtime, channel, labelIndex } = options;
  if (field === undefined && fixedText === undefined && runtime === undefined) return undefined;

  const fieldType = field === undefined ? undefined : context.model.find(item => item.name === field)?.type;
  const diagnostics = context.diagnostics;
  const evaluateText = createLabelTextEvaluator(fixedText, { fieldType, resolveLabel: runtime, field, displayFormat });
  if (runtime !== undefined || field === undefined) return evaluateText;
  return row => {
    const evaluated = evaluateText(row);
    if (evaluated !== undefined) return evaluated;
    if (diagnostics !== undefined) {
      reportChannelRowFailure(diagnostics, {
        channel,
        ...(labelIndex === undefined ? {} : { labelIndex }),
        field,
        row,
        raw: readFieldPath(row, field),
      });
    }
    return fixedText;
  };
};

/** 解析图元内置文本（point.text、label[i].text 与运行时 resolveLabel 回调），与自定义通道 values 隔离 */
const resolveBuiltinTextChannels = (
  mark: IRPlotMark,
  context: ChannelResolveContext,
): {
  text?: ChannelValueEvaluator<IRTextBlock>;
  labelTexts?: Record<number, ChannelValueEvaluator<IRTextBlock>>;
} => {
  const fixedLabels = expandLabelEntries(mark.properties?.label);
  const encodedLabels = expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label);
  const runtime = mark.id !== undefined ? context.resolveLabel?.[mark.id] : undefined;
  const isPointText =
    mark.type === PlotMark.Point && (mark.encodings.text !== undefined || mark.properties?.text !== undefined);

  const text = isPointText
    ? createTextFieldEvaluator(context, {
        channel: 'text',
        field: mark.encodings.text,
        fixedText: mark.properties?.text,
        displayFormat: mark.properties?.displayFormat,
        runtime,
      })
    : undefined;

  const labelTexts: Record<number, ChannelValueEvaluator<IRTextBlock>> = {};
  const labelCount = Math.max(fixedLabels.length, encodedLabels.length, !isPointText && runtime !== undefined ? 1 : 0);
  for (let index = 0; index < labelCount; index += 1) {
    const encoded = encodedLabels.at(index);
    const source = fixedLabels.at(index);
    const labelRuntime = !isPointText && index === 0 ? runtime : undefined;
    if (encoded?.text === undefined && labelRuntime === undefined) continue;
    const displayFormat =
      source !== undefined && 'displayFormat' in source && typeof source.displayFormat === 'string'
        ? source.displayFormat
        : undefined;
    const evaluator = createTextFieldEvaluator(context, {
      channel: 'label.text',
      labelIndex: index,
      field: encoded?.text,
      fixedText: source?.text,
      displayFormat,
      runtime: labelRuntime,
    });
    if (evaluator !== undefined) labelTexts[index] = evaluator;
  }

  return {
    ...(text === undefined ? {} : { text }),
    ...(Object.keys(labelTexts).length === 0 ? {} : { labelTexts }),
  };
};

const createChannelBindingContext = (
  context: ChannelResolveContext,
  dataView: DataView,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
  options: Readonly<{
    channel: string;
    binding: IRPlotChannel;
  }>,
): ChannelBindingContext => {
  const { channel, binding } = options;
  const fieldName = getChannelField(binding);
  const scaleName = getChannelScale(binding);
  let scale: IRPlotScaleOperation | undefined;
  if (scaleName !== undefined) {
    scale = scaleByName.get(scaleName);
    if (scale === undefined) {
      const available = [...scaleByName.keys()].sort();
      throw new RetikzPlotError(`plot: ${channel} channel references unknown scale "${scaleName}"`, {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: { channel, scaleName, providerKey: scaleName, available },
      });
    }
  }

  const fieldDefinition = context.model.find(candidate => candidate.name === fieldName);
  const fieldType = fieldDefinition?.type;
  const fieldOrder = fieldDefinition?.order;

  const mapping = createChannelMappingCapabilities({
    channel,
    field: fieldName,
    fieldType,
    fieldOrder,
    scale,
    dataView,
    resolveScaleMapping: context.resolveScaleMapping,
    resolveChannelScale: context.resolveChannelScale,
    resolveCategoryDomain: context.resolveCategoryDomain,
    resolveColorScheme: context.resolveColorScheme,
    palette: context.palette,
  });

  return {
    field: {
      name: fieldName,
      ...(fieldType !== undefined ? { type: fieldType } : {}),
      ...(fieldOrder !== undefined ? { order: fieldOrder } : {}),
    },
    ...(scale !== undefined ? { scale } : {}),
    dataView,
    read: row => readFieldPath(row, fieldName),
    mapping,
  };
};

const wrapChannelDiagnosticEvaluator = (options: {
  diagnosticChannel: string;
  field: string;
  resolution: ChannelResolution<JsonValue>;
  diagnostics: ChannelResolveContext['diagnostics'];
  labelIndex?: number;
  labelLocation?: string;
}): ChannelValueEvaluator<JsonValue> => {
  const { diagnosticChannel, field, resolution, diagnostics, labelIndex, labelLocation } = options;
  return row => {
    let value: JsonValue | undefined;
    if (labelLocation !== undefined) {
      try {
        value = resolution.evaluate(row);
      } catch (cause) {
        throw new RetikzPlotError(`${labelLocation}: label channel evaluation failed`, { cause });
      }
    } else {
      value = resolution.evaluate(row);
    }
    if (value === undefined && diagnostics !== undefined) {
      reportChannelRowFailure(diagnostics, {
        channel: diagnosticChannel,
        ...(labelIndex === undefined ? {} : { labelIndex }),
        field,
        row,
        raw: readFieldPath(row, field),
      });
    }
    return value;
  };
};

const resolveLabelChannelEvaluators = (
  mark: IRPlotMark,
  markHost: MarkCoreHost,
  context: ChannelResolveContext,
  dataView: DataView,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): MarkLabelChannelEvaluators | undefined => {
  const { channels: channelRegistry, coordinates } = context.registries;
  const allowedBuiltins = markHost === 'node' ? BUILTIN_NODE_LABEL_CHANNELS : BUILTIN_PATH_LABEL_CHANNELS;
  const hostLabelOverrides = BUILTIN_LABEL_CHANNELS_BY_HOST[markHost];
  const diagnostics = context.diagnostics;
  const labelEvaluators: Record<number, Record<string, LabelChannelEvaluator | undefined>> = {};
  let hasLabelEvaluators = false;

  for (const [index, label] of expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label).entries()) {
    if ('channels' in label && label.channels !== undefined) {
      assertCustomLabelChannels(mark, index, label.channels, channelRegistry, coordinates);
    }

    const bucket: Record<string, LabelChannelEvaluator | undefined> = {};
    let hasBucketEntries = false;

    for (const [target, binding] of collectLabelEncodingBindings(label)) {
      const location = `Mark "${mark.id ?? mark.type}" label[${index}].${target}`;
      const diagnosticChannel = `label.${target}`;
      const isBuiltin = isBuiltinChannelName(target);
      if (isBuiltin && !allowedBuiltins.has(target)) {
        throw new RetikzPlotError(`${location}: unsupported label host`, {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel: diagnosticChannel, received: markHost },
        });
      }

      const definition = (isBuiltin ? hostLabelOverrides.get(target) : undefined) ?? channelRegistry.get(target);
      if (definition === undefined) continue;

      const field = getChannelField(binding);
      let resolution: ChannelResolution<JsonValue> | undefined;
      try {
        const bindingContext = createChannelBindingContext(context, dataView, scaleByName, {
          channel: diagnosticChannel,
          binding,
        });
        resolution = definition.bind(bindingContext);
      } catch (cause) {
        throw new RetikzPlotError(`${location}: label channel resolution failed`, { cause });
      }
      if (resolution === undefined) continue;

      bucket[target] = {
        channel: target,
        location,
        evaluate: wrapChannelDiagnosticEvaluator({
          diagnosticChannel,
          field,
          resolution,
          diagnostics,
          labelIndex: index,
          labelLocation: location,
        }),
      };
      hasBucketEntries = true;
    }

    if (hasBucketEntries) {
      labelEvaluators[index] = bucket;
      hasLabelEvaluators = true;
    }
  }

  return hasLabelEvaluators ? labelEvaluators : undefined;
};

/** 确定可提升到外层 `IRScope.defaults.style` 的未编码共享静态样式（优先级裁决归 resolve 层） */
const resolveStaticScopeStyle = (mark: IRPlotMark): IRGraphicStyle | undefined => {
  const strokeWidth = getUnencodedMarkProperty(mark, 'strokeWidth');
  const opacity = getUnencodedMarkProperty(mark, 'opacity');

  if (strokeWidth === undefined && opacity === undefined) return undefined;

  return {
    ...(strokeWidth === undefined ? {} : { strokeWidth }),
    ...(opacity === undefined ? {} : { opacity }),
  };
};

/** 解析当前 mark 的全部纯数据映射视觉通道与附属标签通道求值器 */
export const resolveMarkChannelResolution = (
  mark: IRPlotMark,
  context: ChannelResolveContext,
): MarkChannelResolution => {
  const { channels: channelRegistry, marks: markRegistry, coordinates } = context.registries;
  const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
  const markHost = operationResolution.definition.host;
  const allowedBuiltinMarkChannels = markHost === 'node' ? BUILTIN_NODE_MARK_CHANNELS : BUILTIN_PATH_MARK_CHANNELS;

  assertCustomMarkChannels(
    mark,
    operationResolution.definition.supportsCellProjection === true,
    channelRegistry,
    coordinates,
    context.coordinateType,
  );

  const values: Record<string, ChannelValueEvaluator> = {};
  const descriptors: Array<ChannelScaleDescriptor> = [];
  const diagnostics = context.diagnostics;
  const dataView = createDataView(context.rows, context.model);
  const scaleByName = new Map(context.plot.scales.map(scale => [scale.name, scale] as const));

  const { text, labelTexts } = resolveBuiltinTextChannels(mark, context);
  const labelEvaluators = resolveLabelChannelEvaluators(mark, markHost, context, dataView, scaleByName);
  const scopeStyle = resolveStaticScopeStyle(mark);

  for (const [channel, binding] of collectMarkEncodingBindings(mark)) {
    if (isBuiltinChannelName(channel) && !allowedBuiltinMarkChannels.has(channel)) continue;
    const definition = channelRegistry.get(channel) ?? findCoordinateCellChannel(coordinates, channel)?.definition;
    if (definition === undefined) continue;

    const bindingContext = createChannelBindingContext(context, dataView, scaleByName, {
      channel,
      binding,
    });
    const resolution = definition.bind(bindingContext);
    if (resolution === undefined) continue;

    const evaluate = wrapChannelDiagnosticEvaluator({
      diagnosticChannel: channel,
      field: bindingContext.field.name,
      resolution,
      diagnostics,
    });

    values[channel] = evaluate;
    if (resolution.descriptor !== undefined) descriptors.push(resolution.descriptor);
  }

  return {
    host: markHost,
    channels: {
      defaultColor: context.defaultColor,
      ...(scopeStyle === undefined ? {} : { scopeStyle }),
      ...(text === undefined ? {} : { text }),
      ...(labelTexts === undefined ? {} : { labelTexts }),
      values,
      descriptors,
    },
    ...(labelEvaluators === undefined ? {} : { labelEvaluators }),
  };
};
