import type { CoreProviderContribution } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { flexLayoutProvider, gridLayoutProvider, trackLayoutProvider } from '@retikz/layout';
import { legendProvider, surfaceProvider } from '@retikz/standard/presentation';

import { groupBodyAllocationProvider, linkGroupShellProvider } from '../../_link';
import type { FlowDiagramDefinitionOptions } from '../contract';
import { createFlowDiagramProvider, flowDiagramProviderKey } from './composite';

/**
 * 创建包含 Flow 流程图及其全部外框、布局与图例传递依赖的完整提供者贡献
 * @description 扩展配置会随提供者携带，在编译装配阶段统一合并与校验
 * @param options 可选的 Flow 与 Link 扩展配置，默认为空对象
 * @returns 可直接传入场景编译器的只读 `CoreProviderContribution`
 */
export const createFlowDiagramProviderContribution = (
  options: FlowDiagramDefinitionOptions = {},
): CoreProviderContribution =>
  Object.freeze({
    roots: Object.freeze([flowDiagramProviderKey]),
    providers: Object.freeze([
      pathClipProvider,
      groupBodyAllocationProvider,
      linkGroupShellProvider,
      surfaceProvider,
      flexLayoutProvider,
      gridLayoutProvider,
      legendProvider,
      trackLayoutProvider,
      createFlowDiagramProvider(options),
    ]),
  });
