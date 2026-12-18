import type { CompositeCoreProviderKey, CompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { flexLayoutProvider, gridLayoutProvider } from '@retikz/layout';
import { legendProvider } from '@retikz/standard/presentation';

import { LINK_NAMESPACE, linkGroupShellProviderKey, LinkType } from '../../_link';
import type { FlowDiagramDefinitionOptions } from '../contract';
import type { FlowDiagramDefinitionRegistries } from '../providers';
import { resolveFlowDiagramDefinitionOptions } from '../providers';
import type { FlowDiagramArtifact, IRFlowDiagram } from '../schemas';
import { FlowDiagramArtifactSchema, FlowDiagramSchema } from '../schemas';
import { composeFlowDiagram, createLayoutFlowDiagram } from './compile';
import type { FlowOutput } from './compile';

/** 基于已解析的 Flow 注册表创建 Flow 流程图复合组件定义 */
const createFlowDiagramDefinitionFromOptions = (
  options: FlowDiagramDefinitionRegistries,
): CompositeDefinition<
  IRFlowDiagram,
  IRFlowDiagram,
  FlowOutput,
  typeof LINK_NAMESPACE,
  typeof LinkType.Flow,
  FlowDiagramArtifact
> =>
  defineComposite({
    namespace: LINK_NAMESPACE,
    type: LinkType.Flow,
    schema: FlowDiagramSchema,
    artifactSchema: FlowDiagramArtifactSchema,
    prepare: source => source,
    layout: createLayoutFlowDiagram(options),
    compose: composeFlowDiagram,
  });

/** 使用内置主题与布局注册表的默认 Flow 流程图复合组件定义 */
export const flowDiagramDefinition: CompositeDefinition<
  IRFlowDiagram,
  IRFlowDiagram,
  FlowOutput,
  typeof LINK_NAMESPACE,
  typeof LinkType.Flow,
  FlowDiagramArtifact
> = createFlowDiagramDefinitionFromOptions(resolveFlowDiagramDefinitionOptions([{}]));

/** Flow 流程图复合组件提供者的唯一标识键 */
export const flowDiagramProviderKey: CompositeCoreProviderKey = Object.freeze({
  capability: 'composite',
  namespace: LINK_NAMESPACE,
  type: LinkType.Flow,
});

const makeFlowDiagramDefinition: CoreDependencyProvider<FlowDiagramDefinitionOptions>['makeDefinition'] =
  contributions => createFlowDiagramDefinitionFromOptions(resolveFlowDiagramDefinitionOptions(contributions));

/**
 * 创建携带指定 Flow 与 Link 扩展配置的 Flow 流程图依赖提供者
 * @param options 可选的布局与主题扩展配置，默认为空对象
 * @returns 声明了 GroupShell、Flex、Grid 与 Legend 依赖的提供者
 */
export const createFlowDiagramProvider = (
  options: FlowDiagramDefinitionOptions = {},
): CoreDependencyProvider<FlowDiagramDefinitionOptions> =>
  Object.freeze({
    key: flowDiagramProviderKey,
    dependencies: Object.freeze([
      linkGroupShellProviderKey,
      flexLayoutProvider.key,
      gridLayoutProvider.key,
      legendProvider.key,
    ]),
    params: options,
    makeDefinition: makeFlowDiagramDefinition,
  });
