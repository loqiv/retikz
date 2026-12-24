import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  LabelChannelDelivery,
  AnyChannelDefinition,
  ChannelDefinitionResolveContext,
  MarkChannels,
  NodeChannelDelivery,
  PathChannelDelivery,
  ScaleDescriptor,
  ScopeChannelDelivery,
} from '../../contract';
import {
  authoredMarkProperty,
  channelField,
  ChannelDefinitionKind,
  markChannelEncoding,
  markProperty,
  labelEntries,
  labelEncodingBindings,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import { formatFieldLabelValue, isBuiltinChannelName, reportChannelRowFailure } from '../../providers';
import type { IRPlotMark, IRPlotLabelEncoding } from '../../schemas';
import { resolveMarkOperation } from '../mark';
import type { ChannelResolveContext } from './types';

/** 查找 legend / guide 消费的 channel definition；具体输出能力由 resolve owner 统一提供 */
export const findChannelDefinition = (
  channel: string,
  context: { registry: ReadonlyMap<string, AnyChannelDefinition> },
): AnyChannelDefinition | undefined => context.registry.get(channel);

/** 解析当前 mark 可消费的 channel definition，并组装 values/default/delivery/descriptor */
export const resolveMarkChannels = (mark: IRPlotMark, context: ChannelResolveContext): MarkChannels => {
  const { channels: channelRegistry, marks: markRegistry } = context.registries;
  const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
  const operation = operationResolution.operation;
  const channelKinds = operationResolution.definition.channelKinds?.(operation as never);

  const customChannels = mark.encodings?.channels;
  if (customChannels !== undefined) {
    for (const channel of Object.keys(customChannels)) {
      if (isBuiltinChannelName(channel)) {
        throw new RetikzPlotError(
          `plot: built-in channel "${channel}" must be declared directly on mark.encodings, not under encodings.channels`,
        );
      }
      const definition = channelRegistry.get(channel);
      if (!definition) throw new RetikzPlotError(`plot: channel "${channel}" is not registered`);
      const ownerCoordinate = channelRegistry.coordinateOwners.get(channel);
      if (
        ownerCoordinate !== undefined &&
        context.coordinateType !== undefined &&
        ownerCoordinate !== context.coordinateType
      ) {
        throw new RetikzPlotError(`plot: channel "${channel}" is only supported under "${ownerCoordinate}" coordinate`);
      }
      if (
        channelRegistry.cellProjectionChannels.has(channel) &&
        operationResolution.definition.buildCell === undefined
      ) {
        throw new RetikzPlotError(`plot: channel "${channel}" is only supported on interval marks`);
      }
      if (definition.kind === ChannelDefinitionKind.Label) {
        throw new RetikzPlotError(
          `plot: label channel "${channel}" must be declared under encodings.label.channels, not encodings.channels`,
        );
      }
      if (
        channelKinds !== undefined &&
        !channelRegistry.definitions.some(
          candidate =>
            candidate.channel === channel &&
            (candidate.kind === ChannelDefinitionKind.Position || channelKinds.has(candidate.kind)),
        )
      )
        throw new RetikzPlotError(`plot: mark "${mark.type}" does not consume channel "${channel}"`);
    }
  }

  const values: Record<string, NonNullable<MarkChannels['values']>[string]> = {};
  const defaults: Record<string, NonNullable<MarkChannels['defaults']>[string]> = { color: context.defaultColor };
  const scopeDeliveries: Array<ScopeChannelDelivery> = [];
  const nodeDeliveries: Array<NodeChannelDelivery> = [];
  const pathDeliveries: Array<PathChannelDelivery> = [];
  const descriptors: Array<ScaleDescriptor> = [];

  const registerDescriptor = (descriptor: ScaleDescriptor | undefined): void => {
    if (descriptor === undefined) return;

    descriptors.push(
      descriptor.channel === 'shape' || descriptor.channel === 'size'
        ? {
            ...descriptor,
            ...(typeof defaults.fill === 'string'
              ? { defaultColor: defaults.fill }
              : typeof defaults.color === 'string'
                ? { defaultColor: defaults.color }
                : {}),
          }
        : descriptor,
    );
  };

  const diagnostics = context.diagnostics;
  const definitionContext: ChannelDefinitionResolveContext = {
    resolveScaleMapping: context.resolveScaleMapping,
    node: context.node,
    rows: context.rows,
    model: context.model,
    resolveChannelScale: context.resolveChannelScale,
    resolveCategoryDomain: context.resolveCategoryDomain,
    resolveColorScheme: context.resolveColorScheme,
    ...(context.palette !== undefined ? { palette: context.palette } : {}),
    ...(diagnostics !== undefined ? { diagnostics } : {}),
  };
  const labelDeliveries: Array<LabelChannelDelivery> = [];
  const labelSource = mark.encodings?.label;
  const host = operationResolution.definition.labelHost;
  const fixedLabels = labelEntries(mark.properties?.label);
  for (const [index, label] of labelEntries<IRPlotLabelEncoding>(labelSource).entries()) {
    if (label.text !== undefined) {
      const field = label.text;
      const type = context.model.find(item => item.name === field)?.type;
      const source = fixedLabels.at(index);
      const fixedText = source?.text;
      const format = source !== undefined && 'displayFormat' in source ? source.displayFormat : undefined;
      values[`label.${index}.text`] = row => {
        const raw = readFieldPath(row, field);
        if (raw === null || raw === undefined) {
          if (diagnostics !== undefined) {
            reportChannelRowFailure(diagnostics, {
              channel: 'label.text',
              labelIndex: index,
              field,
              row,
              raw,
            });
          }
          return fixedText;
        }
        return formatFieldLabelValue(raw, format, type);
      };
    }
    if ('channels' in label && label.channels !== undefined) {
      for (const target of Object.keys(label.channels)) {
        const channelName = `label.${target}`;
        if (isBuiltinChannelName(channelName)) {
          throw new RetikzPlotError(
            `Mark "${mark.id ?? mark.type}" label[${index}].channels.${target}: built-in label channel must be declared directly on label, not under label.channels`,
          );
        }
        const ownerCoordinate = channelRegistry.coordinateOwners.get(channelName);
        if (
          ownerCoordinate !== undefined &&
          context.coordinateType !== undefined &&
          ownerCoordinate !== context.coordinateType
        ) {
          throw new RetikzPlotError(
            `plot: channel "${channelName}" is only supported under "${ownerCoordinate}" coordinate`,
          );
        }
      }
    }
    for (const [target, binding] of labelEncodingBindings(label)) {
      const channelName = `label.${target}`;
      const definition = channelRegistry.get(channelName);
      const location = `Mark "${mark.id ?? mark.type}" label[${index}].${target}`;
      if (definition?.kind !== ChannelDefinitionKind.Label)
        throw new RetikzPlotError(`${location}: label channel is not registered`);
      if (
        (channelKinds !== undefined && !channelKinds.has(ChannelDefinitionKind.Label)) ||
        host === undefined ||
        !definition.hosts.includes(host)
      )
        throw new RetikzPlotError(`${location}: unsupported label host`);
      const isBuiltin = isBuiltinChannelName(channelName);
      try {
        const field = channelField(binding);
        const resolution = definition.resolve(definitionContext, binding, host, mark);
        labelDeliveries.push({
          index,
          apply: (output, row) => {
            let value: JsonValue | undefined;
            try {
              value = resolution.resolver(row);
            } catch (cause) {
              throw new RetikzPlotError(`${location}: label channel delivery failed`, { cause });
            }
            if (value === undefined) {
              if (diagnostics !== undefined) {
                reportChannelRowFailure(diagnostics, {
                  channel: channelName,
                  labelIndex: index,
                  field,
                  row,
                  raw: readFieldPath(row, field),
                });
              }
              return;
            }
            if (isBuiltin) {
              try {
                definition.deliver(output, value, host);
              } catch (cause) {
                throw new RetikzPlotError(`${location}: label channel delivery failed`, { cause });
              }
              return;
            }
            // 自定义标签通道对可序列化标签对象深拷贝隔离，确保回调抛错时不污染原固定属性
            const draft = structuredClone(output);
            try {
              definition.deliver(draft, value, host);
            } catch (cause) {
              throw new RetikzPlotError(`${location}: label channel delivery failed`, { cause });
            }
            Object.assign(output, draft);
          },
        });
      } catch (cause) {
        throw new RetikzPlotError(`${location}: label channel resolution failed`, { cause });
      }
    }
  }

  for (const definition of channelRegistry.definitions) {
    if (channelKinds !== undefined && !channelKinds.has(definition.kind)) continue;

    switch (definition.kind) {
      case ChannelDefinitionKind.Mark: {
        const resolution = definition.resolve(definitionContext, mark);
        if (!resolution) break;

        values[definition.channel] = resolution.resolver;
        if (resolution.defaultValue !== undefined) defaults[definition.channel] = resolution.defaultValue;
        registerDescriptor(resolution.descriptor);
        break;
      }

      case ChannelDefinitionKind.Scope: {
        const resolution = definition.resolve(definitionContext, mark);
        if (!resolution) break;

        scopeDeliveries.push({
          channel: definition.channel,
          value: resolution.value,
          deliver: (scope, value, deliveryContext) => definition.deliver(scope, value as never, deliveryContext),
        });
        registerDescriptor(resolution.descriptor);
        break;
      }

      case ChannelDefinitionKind.Path: {
        const property = markProperty<JsonValue>(mark, definition.channel);
        if (property !== undefined) {
          pathDeliveries.push({
            channel: definition.channel,
            resolver: () => property,
            deliver: (target, value, deliveryContext) => definition.deliver(target, value as never, deliveryContext),
          });
          break;
        }
        const resolution = definition.resolve(definitionContext, mark);
        if (!resolution) break;

        const fallback = authoredMarkProperty<JsonValue>(mark, definition.channel);
        const isBuiltin = isBuiltinChannelName(definition.channel);
        const encoding = isBuiltin ? undefined : markChannelEncoding(mark, definition.channel);
        const boundField = encoding === undefined ? undefined : channelField(encoding);
        pathDeliveries.push({
          channel: definition.channel,
          resolver: row => {
            const value = resolution.resolver(row);
            if (value !== undefined) return value;
            if (!isBuiltin && diagnostics !== undefined && boundField !== undefined) {
              reportChannelRowFailure(diagnostics, {
                channel: definition.channel,
                field: boundField,
                row,
                raw: readFieldPath(row, boundField),
              });
            }
            return fallback;
          },
          deliver: (path, value, deliveryContext) => definition.deliver(path, value as never, deliveryContext),
        });
        registerDescriptor(resolution.descriptor);
        break;
      }

      case ChannelDefinitionKind.Node: {
        const property = markProperty<JsonValue>(mark, definition.channel);
        if (property !== undefined) {
          nodeDeliveries.push({
            channel: definition.channel,
            resolver: () => property,
            deliver: (target, value, deliveryContext) => definition.deliver(target, value as never, deliveryContext),
          });
          break;
        }

        const resolution = definition.resolve(definitionContext, mark);
        if (!resolution) break;

        const fallback = authoredMarkProperty<JsonValue>(mark, definition.channel);
        const isBuiltin = isBuiltinChannelName(definition.channel);
        const encoding = isBuiltin ? undefined : markChannelEncoding(mark, definition.channel);
        const boundField = encoding === undefined ? undefined : channelField(encoding);
        nodeDeliveries.push({
          channel: definition.channel,
          resolver: row => {
            if (row === undefined) return fallback;
            const value = resolution.resolver(row);
            if (value !== undefined) return value;
            if (!isBuiltin && diagnostics !== undefined && boundField !== undefined) {
              reportChannelRowFailure(diagnostics, {
                channel: definition.channel,
                field: boundField,
                row,
                raw: readFieldPath(row, boundField),
              });
            }
            return fallback;
          },
          deliver: (node, value, deliveryContext) => definition.deliver(node, value as never, deliveryContext),
        });
        registerDescriptor(resolution.descriptor);
        break;
      }

      default:
        break;
    }
  }

  if (descriptors.some(descriptor => descriptor.channel === 'opacity')) {
    // 等待所有 paint 通道解析完成，避免 registry 顺序影响图例取色
    const colors = new Set<string>();
    for (const channel of ['color', 'fill', 'stroke']) {
      if (!Object.hasOwn(values, channel)) continue;
      const paintDescriptor = descriptors.find(descriptor => descriptor.channel === channel);
      for (const paint of paintDescriptor?.range ?? [defaults[channel]]) {
        if (paint === 'none') continue;
        colors.add(typeof paint === 'string' ? paint : 'currentColor');
      }
    }
    const color = colors.size === 0 ? context.defaultColor : colors.size === 1 ? [...colors][0] : 'currentColor';
    for (const [index, descriptor] of descriptors.entries()) {
      if (descriptor.channel === 'opacity') descriptors[index] = { ...descriptor, defaultColor: color };
    }
  }

  return { values, defaults, scopeDeliveries, nodeDeliveries, pathDeliveries, descriptors, labelDeliveries };
};
