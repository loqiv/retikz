import { safeThrownDetail } from '@retikz/core';
import type { LoweredTex, TexLowerer } from '@retikz/core';

import type { MathJaxSvgEngine } from '../mathjax';
import type { SvgLoweringResult, TexLoweringDiagnostic } from '../svg';
import { lowerMathJaxSvg } from '../svg';
import type { TexLoweringOptions } from './types';

type CachedLoweringEntry =
  | { readonly ok: true; readonly value: LoweredTex }
  | { readonly ok: false; readonly diagnostic: Readonly<TexLoweringDiagnostic> };

/** 单个 lowerer 实例的 LRU 缓存条目上限，防止长生命周期与动态公式场景内存无限增长 */
const MAX_LOWER_TEX_CACHE_ENTRIES = 512;

/**
 * 将同步 SVG 引擎适配为 Core `TexLowerer`，并按公式参数以有界 LRU 缓存确定性结果
 * @description 负责将 TeX 公式经引擎转为 SVG 后展开为字形路径并缓存最近结果（上限 512 条），不负责引擎初始化或最终渲染
 * @param engine 提供同步 TeX 转 SVG 能力的引擎实例
 * @param options 控制转换失败诊断的可选配置
 * @returns 可注入编译配置的同步 `TexLowerer`；转换失败时返回 `null` 并触发 `onDiagnostic`（命中缓存的确定性失败也会再次触发诊断）
 * @example
 * ```ts
 * import { createLowerTex, createMathJaxEngine, MathJaxProfile } from '@retikz/tex';
 *
 * const engine = await createMathJaxEngine({ profile: MathJaxProfile.Math });
 * const lowerTex = createLowerTex(engine, {
 *   onDiagnostic: diagnostic => console.warn(diagnostic.message),
 * });
 * ```
 */
export const createLowerTex = (engine: MathJaxSvgEngine, options?: TexLoweringOptions): TexLowerer => {
  const cache = new Map<string, CachedLoweringEntry>();
  const writeCache = (key: string, entry: CachedLoweringEntry): void => {
    if (cache.has(key)) {
      cache.delete(key);
    } else if (cache.size >= MAX_LOWER_TEX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(key, entry);
  };

  return (content, style) => {
    const key = `${style.fontSize}:${content.displayMode ? 1 : 0}:${content.tex}`;
    const cached = cache.get(key);
    if (cached !== undefined) {
      cache.delete(key);
      cache.set(key, cached);
      if (!cached.ok) options?.onDiagnostic?.({ ...cached.diagnostic });
      return cached.ok ? cached.value : null;
    }

    let result: SvgLoweringResult;
    try {
      const svg = engine.convert(content.tex, { display: content.displayMode ?? false });
      result = lowerMathJaxSvg(svg, style.fontSize, content.tex);
    } catch (error) {
      options?.onDiagnostic?.({
        kind: 'engine-error',
        source: content.tex,
        message: safeThrownDetail(error),
      });
      return null;
    }

    if (!result.ok) {
      const diagnostic = Object.freeze({ ...result.diagnostic });
      writeCache(key, { ok: false, diagnostic });
      options?.onDiagnostic?.({ ...diagnostic });
      return null;
    }

    writeCache(key, { ok: true, value: result.value });

    return result.value;
  };
};
