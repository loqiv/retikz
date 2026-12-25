import { assertPositiveNumber, RetikzError } from '@retikz/foundation';
import { RetikzRenderErrorCode } from '@retikz/render/runtime';

import { isRetikzCliError, RetikzCliError, RetikzCliErrorCode } from './error.js';
import type { Diagnostic } from './error.js';
import type { PreparedDiagram } from './prepare.js';

/** PNG 输出选项；不指定背景则保留透明通道 */
export interface PngOptions {
  /**
   * 导出像素倍率
   * @default 1
   */
  dpr?: number;
  /** 可选的背景填充色；省略时保持透明背景 */
  background?: string;
}

/** PNG 渲染结果 */
export interface RenderedPng {
  /** 输出媒体类型 */
  mediaType: 'image/png';
  /** PNG 二进制内容 */
  content: Uint8Array;
  /** 渲染阶段收集的降级告警 */
  warnings: Array<Diagnostic>;
}

/** 将已编译的 Scene 编码为 PNG；限制原生位图分配，不改变布局坐标 */
export const renderPng = async (
  { scene, theme }: PreparedDiagram,
  { dpr = 1, background }: PngOptions = {},
): Promise<RenderedPng> => {
  assertPositiveNumber(
    dpr,
    'dpr',
    () =>
      new RetikzCliError({
        code: RetikzCliErrorCode.PngOption,
        message: 'PNG DPR must be positive and finite.',
        details: { exitCode: 2, receiptCode: 'ARGUMENT' },
      }),
  );
  if (background !== undefined && !background.trim()) {
    throw new RetikzCliError({
      code: RetikzCliErrorCode.PngOption,
      message: 'PNG background cannot be empty.',
      details: { exitCode: 2, receiptCode: 'ARGUMENT' },
    });
  }

  const { width, height } = scene.layout;
  const canFitBitmap = (scale: number) => {
    const pixelWidth = Math.ceil(width * scale);
    const pixelHeight = Math.ceil(height * scale);
    return (
      pixelWidth > 0 &&
      pixelHeight > 0 &&
      pixelWidth <= 16384 &&
      pixelHeight <= 16384 &&
      pixelWidth * pixelHeight <= 16777216
    );
  };
  if (!canFitBitmap(dpr)) {
    const message = 'PNG dimensions must be positive, at most 16384 px per side and 16777216 pixels total.';
    if (canFitBitmap(1)) {
      throw new RetikzCliError({
        code: RetikzCliErrorCode.PngOption,
        message: message + ' Reduce DPR.',
        details: { exitCode: 2, receiptCode: 'ARGUMENT' },
      });
    }
    throw new RetikzCliError({
      code: RetikzCliErrorCode.Input,
      message,
      details: { diagnostics: [{ code: 'PNG_SIZE', message }], exitCode: 3 },
    });
  }

  const { renderSceneToImage } = await import('@retikz/render/canvas-node');
  const warnings: Array<Diagnostic> = [];
  try {
    const content = await renderSceneToImage(scene, {
      width,
      height,
      devicePixelRatio: dpr,
      background,
      currentColor: theme === 'dark' ? '#f8fafc' : '#000000',
      onWarn: warning => {
        warnings.push({ code: `CANVAS_${warning.feature.toUpperCase()}_WARN`, message: warning.message });
      },
      format: 'png',
    });
    return { content, mediaType: 'image/png', warnings };
  } catch (error) {
    if (
      error instanceof RetikzError &&
      error.code === RetikzRenderErrorCode.CanvasNode &&
      error.details.reason === 'missing-peer'
    ) {
      throw new RetikzCliError({
        code: RetikzCliErrorCode.CanvasUnavailable,
        message: 'PNG requires a working @napi-rs/canvas installation.',
        details: { exitCode: 4, receiptCode: 'CANVAS_UNAVAILABLE' },
        cause: error,
      });
    }
    if (isRetikzCliError(error)) throw error;
    throw new RetikzCliError({
      code: RetikzCliErrorCode.Default,
      message: error instanceof Error ? error.message : String(error),
      details: { exitCode: 1, receiptCode: 'INTERNAL' },
      cause: error,
    });
  }
};
