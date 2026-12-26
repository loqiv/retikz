import type { IRGraphicStyle, IRTextBlock } from '@retikz/core';
import type { DataView } from '@retikz/data';
import { createDataView, inferFieldType, readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  AnyChannelDefinition,
  ChannelBindingContext,
  ChannelResolution,
  ChannelScaleDescriptor,
  ChannelValueEvaluator,
} from '../../contract';
import {
  ChannelTarget,
  collectLabelEncodingBindings,
  expandLabelEntries,
  getChannelField,
  getChannelScale,
  getMarkChannelEncoding,
  getUnencodedMarkProperty,
} from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import type { ChannelRegistry, MarkCoreHost } from '../../providers';
import type { IRPlotChannel, IRPlotLabelEncoding, IRPlotMark, IRPlotScaleOperation } from '../../schemas';
import { isBuiltinChannelName, PlotMark } from '../../schemas';
import { resolveMarkOperation } from '../mark';
import { reportChannelRowFailure } from './diagnostics';
import { createChannelMappingCapabilities } from './mapping';
import { createLabelTextEvaluator } from './text';
import type {
  ChannelDeliveryBinding,
  ChannelResolveContext,
  LabelChannelDeliveryBinding,
  MarkChannelResolution,
} from './types';

const resolveMarkChannelBinding = (mark: IRPlotMark, channel: string): IRPlotChannel | undefined => {
  if (mark.type === PlotMark.Link) {
    if (channel === 'ribbon.width') return mark.encodings.ribbon?.width;
    if (channel === 'ribbon.endWidth') return mark.encodings.ribbon?.endWidth;
  }
  return getMarkChannelEncoding(mark, channel);
};

const isLabelOnlyDefinition = (definition: AnyChannelDefinition): boolean =>
  definition.deliver !== undefined &&
  definition.deliver.node === undefined &&
  definition.deliver.path === undefined &&
  (definition.deliver.nodeLabel !== undefined || definition.deliver.pathLabel !== undefined);

const hasLabelHostDelivery = (definition: AnyChannelDefinition): boolean =>
  definition.deliver?.nodeLabel !== undefined || definition.deliver?.pathLabel !== undefined;

const assertCustomMarkChannels = (
  mark: IRPlotMark,
  markHost: MarkCoreHost,
  supportsCellProjection: boolean,
  channelRegistry: ChannelRegistry,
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
    const definition = channelRegistry.get(channel);
    if (!definition) {
      const available = [...channelRegistry.keys()].filter(name => !isBuiltinChannelName(name)).sort();
      throw new RetikzPlotError(`plot: channel "${channel}" is not registered`, {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: { providerKey: channel, channel, available },
      });
    }
    const ownerCoordinate = channelRegistry.coordinateOwners.get(channel);
    if (ownerCoordinate !== undefined && coordinateType !== undefined && ownerCoordinate !== coordinateType) {
      throw new RetikzPlotError(`plot: channel "${channel}" is only supported under "${ownerCoordinate}" coordinate`, {
        code: RetikzPlotErrorCode.ChannelInvalid,
        details: { channel, expected: ownerCoordinate, received: coordinateType },
      });
    }
    if (channelRegistry.cellProjectionChannels.has(channel) && !supportsCellProjection) {
      throw new RetikzPlotError(`plot: channel "${channel}" is only supported on interval marks`, {
        code: RetikzPlotErrorCode.ChannelInvalid,
        details: { channel, expected: 'interval' },
      });
    }
    if (isLabelOnlyDefinition(definition)) {
      throw new RetikzPlotError(
        `plot: label channel "${channel}" must be declared under encodings.label.channels, not encodings.channels`,
        {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel },
        },
      );
    }
    if (definition.deliver !== undefined && definition.deliver[markHost] === undefined) {
      throw new RetikzPlotError(`plot: mark "${mark.type}" does not consume channel "${channel}"`, {
        code: RetikzPlotErrorCode.ChannelInvalid,
        details: { channel, received: mark.type },
      });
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
    target: ChannelTarget;
    mark: IRPlotMark;
    binding: IRPlotChannel;
  }>,
): ChannelBindingContext => {
  const { channel, target, mark, binding } = options;
  const field = getChannelField(binding);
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

  const fieldDefinition = context.model.find(candidate => candidate.name === field);
  const fieldType = fieldDefinition?.type;
  const fieldOrder = fieldDefinition?.order;
  let inferredFieldType: ReturnType<typeof inferFieldType> | undefined;
  let hasInferredFieldType = false;

  const mapping = createChannelMappingCapabilities({
    channel,
    field,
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
    channel,
    target,
    mark,
    field,
    ...(fieldType !== undefined ? { fieldType } : {}),
    ...(fieldOrder !== undefined ? { fieldOrder } : {}),
    ...(scale !== undefined ? { scale } : {}),
    dataView,
    read: row => readFieldPath(row, field),
    inferFieldType: () => {
      if (fieldType !== undefined) return fieldType;
      if (!hasInferredFieldType) {
        hasInferredFieldType = true;
        inferredFieldType = inferFieldType(dataView.rows, field);
      }
      return inferredFieldType;
    },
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
        throw new RetikzPlotError(`${labelLocation}: label channel delivery failed`, { cause });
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

const resolveLabelChannelBindings = (
  mark: IRPlotMark,
  markHost: MarkCoreHost,
  context: ChannelResolveContext,
  dataView: DataView,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): Record<number, Array<LabelChannelDeliveryBinding>> | undefined => {
  const { channels: channelRegistry } = context.registries;
  const labelTarget = markHost === 'node' ? ChannelTarget.NodeLabel : ChannelTarget.PathLabel;
  const diagnostics = context.diagnostics;
  const labelBindings: Record<number, Array<LabelChannelDeliveryBinding>> = {};
  let hasLabelBindings = false;

  for (const [index, label] of expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label).entries()) {
    if ('channels' in label && label.channels !== undefined) {
      for (const target of Object.keys(label.channels)) {
        if (isBuiltinChannelName(target)) {
          throw new RetikzPlotError(
            `Mark "${mark.id ?? mark.type}" label[${index}].channels.${target}: built-in label channel must be declared directly on label, not under label.channels`,
            {
              code: RetikzPlotErrorCode.ChannelInvalid,
              details: { channel: `label.${target}` },
            },
          );
        }
        const ownerCoordinate = channelRegistry.coordinateOwners.get(target);
        if (
          ownerCoordinate !== undefined &&
          context.coordinateType !== undefined &&
          ownerCoordinate !== context.coordinateType
        ) {
          throw new RetikzPlotError(
            `plot: channel "${target}" is only supported under "${ownerCoordinate}" coordinate`,
            {
              code: RetikzPlotErrorCode.ChannelInvalid,
              details: { channel: `label.${target}`, expected: ownerCoordinate, received: context.coordinateType },
            },
          );
        }
      }
    }

    const bucket: Array<LabelChannelDeliveryBinding> = [];

    for (const [target, binding] of collectLabelEncodingBindings(label)) {
      const definition = channelRegistry.get(target);
      const location = `Mark "${mark.id ?? mark.type}" label[${index}].${target}`;
      const diagnosticChannel = `label.${target}`;
      if (definition === undefined || !hasLabelHostDelivery(definition)) {
        throw new RetikzPlotError(`${location}: label channel is not registered`, {
          code: RetikzPlotErrorCode.ProviderUnknown,
          details: { channel: diagnosticChannel, providerKey: target },
        });
      }
      const field = getChannelField(binding);
      const hostWriter = markHost === 'node' ? definition.deliver?.nodeLabel : definition.deliver?.pathLabel;
      if (hostWriter === undefined) {
        throw new RetikzPlotError(`${location}: unsupported label host`, {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { channel: diagnosticChannel, received: markHost },
        });
      }

      let resolution: ChannelResolution<JsonValue> | undefined;
      try {
        const bindingContext = createChannelBindingContext(context, dataView, scaleByName, {
          channel: diagnosticChannel,
          target: labelTarget,
          mark,
          binding,
        });
        resolution = definition.bind(bindingContext);
      } catch (cause) {
        throw new RetikzPlotError(`${location}: label channel resolution failed`, { cause });
      }
      if (resolution === undefined) continue;

      bucket.push({
        channel: target,
        definition,
        location,
        evaluate: wrapChannelDiagnosticEvaluator({
          diagnosticChannel,
          field,
          resolution,
          diagnostics,
          labelIndex: index,
          labelLocation: location,
        }),
      });
    }

    if (bucket.length > 0) {
      labelBindings[index] = bucket;
      hasLabelBindings = true;
    }
  }

  return hasLabelBindings ? labelBindings : undefined;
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

/** 解析当前 mark 可消费的视觉通道定义，同步产出纯语义 `MarkChannels` 与供 pipeline 绑定执行 `deliver` 的待投递绑定 */
export const resolveMarkChannelResolution = (
  mark: IRPlotMark,
  context: ChannelResolveContext,
): MarkChannelResolution => {
  const { channels: channelRegistry, marks: markRegistry } = context.registries;
  const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
  const markHost = operationResolution.definition.host;

  assertCustomMarkChannels(
    mark,
    markHost,
    operationResolution.definition.supportsCellProjection === true,
    channelRegistry,
    context.coordinateType,
  );

  const values: Record<string, ChannelValueEvaluator> = {};
  const markBindings: Array<ChannelDeliveryBinding> = [];
  const descriptors: Array<ChannelScaleDescriptor> = [];
  const diagnostics = context.diagnostics;
  const dataView = createDataView(context.rows, context.model);
  const scaleByName = new Map(context.plot.scales.map(scale => [scale.name, scale] as const));

  const { text, labelTexts } = resolveBuiltinTextChannels(mark, context);
  const labelBindings = resolveLabelChannelBindings(mark, markHost, context, dataView, scaleByName);
  const scopeStyle = resolveStaticScopeStyle(mark);

  for (const definition of channelRegistry.values()) {
    if (definition.deliver !== undefined && definition.deliver[markHost] === undefined) continue;

    const binding = resolveMarkChannelBinding(mark, definition.channel);
    if (binding === undefined) continue;

    const target: ChannelTarget = definition.deliver === undefined ? ChannelTarget.Mark : markHost;
    const bindingContext = createChannelBindingContext(context, dataView, scaleByName, {
      channel: definition.channel,
      target,
      mark,
      binding,
    });
    const resolution = definition.bind(bindingContext);
    if (resolution === undefined) continue;

    const evaluate = wrapChannelDiagnosticEvaluator({
      diagnosticChannel: definition.channel,
      field: bindingContext.field,
      resolution,
      diagnostics,
    });

    values[definition.channel] = evaluate;

    if (definition.deliver?.[markHost] !== undefined) {
      markBindings.push({
        channel: definition.channel,
        definition,
        evaluate,
      });
    }

    if (resolution.descriptor !== undefined) descriptors.push(resolution.descriptor);
  }

  return {
    channels: {
      defaultColor: context.defaultColor,
      ...(scopeStyle === undefined ? {} : { scopeStyle }),
      ...(text === undefined ? {} : { text }),
      ...(labelTexts === undefined ? {} : { labelTexts }),
      values,
      descriptors,
    },
    bindings: {
      host: markHost,
      mark: markBindings,
      ...(labelBindings === undefined ? {} : { labels: labelBindings }),
    },
  };
};
