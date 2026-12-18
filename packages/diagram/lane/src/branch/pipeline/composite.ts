import type { CompositeCoreProviderKey, CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { flexLayoutProvider, overlayLayoutProvider, trackLayoutProvider } from '@retikz/layout';
import { legendProvider, surfaceProvider } from '@retikz/standard/presentation';

import { LANE_NAMESPACE, LaneType } from '../../_lane';
import type { BranchDiagramDefinitionOptions } from '../contract';
import { resolveBranchDefinitionOptions } from '../providers';
import { BranchDiagramArtifactSchema, BranchDiagramSchema } from '../schema';
import { composeBranchDiagram, layoutBranchDiagram, resolveBranchCompileOptions } from './compile';

/** Branch 分支图复合组件提供者的唯一标识键 */
export const branchDiagramProviderKey: CompositeCoreProviderKey = Object.freeze({
  capability: 'composite',
  namespace: LANE_NAMESPACE,
  type: LaneType.Branch,
});

const makeDefinition: CoreDependencyProvider<BranchDiagramDefinitionOptions>['makeDefinition'] = optionSets => {
  const { definition, options } = resolveBranchDefinitionOptions(optionSets);
  const compileOptions = resolveBranchCompileOptions(options);

  return defineComposite({
    namespace: LANE_NAMESPACE,
    type: LaneType.Branch,
    schema: BranchDiagramSchema,
    artifactSchema: BranchDiagramArtifactSchema,
    prepare: source => source,
    layout: (source, request, context) => layoutBranchDiagram(source, request, context, definition, compileOptions),
    compose: composeBranchDiagram,
  });
};

/**
 * 创建携带布局与主题扩展配置的 Branch 分支图依赖提供者
 * @param options 可选的 Branch 与 Lane 扩展配置，默认为空对象
 * @returns 声明了 Overlay、Flex 与 Legend 依赖的提供者
 */
export const createBranchDiagramProvider = (
  options: BranchDiagramDefinitionOptions = {},
): CoreDependencyProvider<BranchDiagramDefinitionOptions> => ({
  key: branchDiagramProviderKey,
  dependencies: [surfaceProvider.key, overlayLayoutProvider.key, flexLayoutProvider.key, legendProvider.key],
  params: options,
  makeDefinition,
});

/**
 * 创建包含 Branch 分支图及其全部布局与图例传递依赖的完整提供者贡献
 * @param options 可选的 Branch 与 Lane 扩展配置，默认为空对象
 * @returns 可直接传入场景编译器的 `CoreProviderContribution`
 */
export const createBranchDiagramProviderContribution = (
  options: BranchDiagramDefinitionOptions = {},
): CoreProviderContribution => ({
  roots: [branchDiagramProviderKey],
  providers: [
    pathClipProvider,
    surfaceProvider,
    flexLayoutProvider,
    overlayLayoutProvider,
    legendProvider,
    trackLayoutProvider,
    createBranchDiagramProvider(options),
  ],
});
