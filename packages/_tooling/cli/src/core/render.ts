import type { ThemeMode } from '@retikz/core';
import { renderToSvgString, SvgOutputMode } from '@retikz/render/svg';

import type { CliDiagnostic } from './error.js';
import { prepareDiagram } from './prepare.js';
import type { PrepareDiagramOptions, PreparedDiagram } from './prepare.js';

/** SVG 渲染结果 */
export interface RenderedSvg {
  /** 输出媒体类型 */
  mediaType: 'image/svg+xml';
  /** 完整 SVG 文本 */
  content: string;
  /** 渲染阶段收集的降级告警 */
  warnings: Array<CliDiagnostic>;
}

/** 渲染已准备的 Scene，不重新编译，也不决定输出路径 */
export const renderPrepared = ({ scene }: PreparedDiagram): RenderedSvg => {
  const warnings: Array<CliDiagnostic> = [];
  const content = renderToSvgString(scene, {
    idPrefix: 'retikz',
    mode: SvgOutputMode.Static,
    onWarn: warning => {
      warnings.push({ code: 'SVG_ANIMATION_WARN', message: warning.message });
    },
  });
  return { mediaType: 'image/svg+xml', content, warnings };
};

/** 校验并编译 Retikz JSON IR，返回完整 SVG 字符串 */
export const renderSvg = (input: unknown, themeOrOptions?: ThemeMode | PrepareDiagramOptions): string =>
  renderPrepared(prepareDiagram(input, themeOrOptions)).content;
