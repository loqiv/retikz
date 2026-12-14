import type { CompileResult } from '@retikz/reconciler';
import type { TableLayoutManifest } from '@retikz/table';
import { isRootTableArtifact } from '@retikz/table';
import { renderToSvg } from '@retikz/vanilla';

import { RetikzTableVanillaError } from '../error';
import type { TableRenderArtifactResult, TableRenderArtifactOptions, TableRenderOptions } from './types';

/** 同步编译已校验根清单；异步宿主只在请求清单时从本次编译产物中提取 */
export const renderTableOutput = (
  result: CompileResult & { readonly manifest?: TableLayoutManifest },
  options: Pick<TableRenderOptions | TableRenderArtifactOptions, 'output' | 'animation' | 'artifacts'>,
): string | TableRenderArtifactResult => {
  const svg = renderToSvg(result.scene, { output: options.output, animation: options.animation });
  if (options.artifacts !== true) return svg;

  let manifest = result.manifest;
  if (manifest === undefined) {
    const artifacts = (result.artifacts ?? []).filter(isRootTableArtifact);
    if (artifacts.length !== 1)
      throw new RetikzTableVanillaError(`Table expected exactly one root artifact, received ${artifacts.length}`);
    manifest = artifacts[0].value;
  }

  return Object.freeze({ svg, manifest });
};
