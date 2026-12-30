import type { PropertyPath } from '@retikz/foundation';

import { compositeParseContext } from '../../schemas';
import type { IRComposite } from '../../schemas';
import { extractProviderElementPayload, parseProviderPayload } from '../provider';
import { assertClassValue } from '../style';
import type { CompositeBinding, CompositeRegistry, CompositeResolution, RegisteredCompositeBinding } from './types';

/** 按命名空间和类型查找复合组件定义，返回已注册绑定或未注册标记 */
export const bindComposite = (source: IRComposite, composites: CompositeRegistry): CompositeBinding => {
  const key = `${source.namespace}.${source.type}`;
  const definition = composites.get(source.namespace)?.get(source.type);
  if (definition === undefined) return { kind: 'unregistered', key };

  return {
    kind: 'compile',
    key,
    namespace: definition.namespace,
    type: definition.type,
    source,
    schema: definition.schema,
    ...(definition.defaultsSchema === undefined ? {} : { defaultsSchema: definition.defaultsSchema }),
    // 回调与两个 schema 来自同一定义。调度方只注入通过该定义校验的默认层，未声明时传空数组
    prepare: definition.prepare as RegisteredCompositeBinding['prepare'],
    layout: definition.layout as RegisteredCompositeBinding['layout'],
    compose: definition.compose as RegisteredCompositeBinding['compose'],
    ...(definition.artifactSchema === undefined ? {} : { artifactSchema: definition.artifactSchema }),
  };
};

/**
 * 按已绑定定义的 schema 解析组件 IR，保留后续编译所需的定义信息。
 * @param compilation 本轮编译的身份；仅在本轮输入保持只读时借用开放 JSON 字段，不得跨轮复用
 */
export const resolveComposite = (
  binding: RegisteredCompositeBinding,
  irPath: PropertyPath,
  compilation?: object,
): CompositeResolution => {
  if (binding.source.class !== undefined) assertClassValue(binding.source.class, [...irPath, 'class']);
  return {
    ...binding,
    ir: parseProviderPayload({
      capability: 'composite',
      providerName: binding.key,
      irPath,
      payloadName: 'payload',
      schema: binding.schema,
      parseContext: compilation && compositeParseContext(compilation),
      value: extractProviderElementPayload(binding.source),
    }),
  };
};
