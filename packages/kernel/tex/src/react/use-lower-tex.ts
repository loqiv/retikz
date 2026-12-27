import { safeThrownDetail } from '@retikz/core';
import type { TexLowerer } from '@retikz/core';
import { useEffect, useRef, useState } from 'react';

import type { MathJaxLowerTexOptions, TexLoweringDiagnostic } from '../lower';
import { createLowerTex } from '../lower';
import type { MathJaxExtension, MathJaxSvgEngine } from '../mathjax';
import { createMathJaxEngine, resolveMathJaxExtensions } from '../mathjax';

type EngineEntry = {
  promise: Promise<MathJaxSvgEngine>;
  diagnosticReported: boolean;
};

/**
 * MathJax lowerer 的异步初始化状态
 * @description 表示当前 React 组件对应配置的引擎与 lowerer 是否可用：loading 时尚未完成初始化，ready 提供可传给 `@retikz/react` 的 `lowerTex`，error 提供可展示的诊断。它是 Hook 的输出快照，不保存跨组件的 UI 状态
 */
export type MathJaxLowerTexState =
  | {
      /** 当前配置的引擎尚未完成初始化 */
      status: 'loading';
    }
  | {
      /** 当前配置的 lowerer 已可用 */
      status: 'ready';
      /** 可传给 Layout 的同步公式转换函数；后续公式转换失败通过 onDiagnostic 报告 */
      lowerTex: TexLowerer;
    }
  | {
      /** 当前配置的引擎初始化失败 */
      status: 'error';
      /** 初始化失败的诊断，source 为空字符串 */
      diagnostic: TexLoweringDiagnostic;
    };

type TexLoweringStateEntry = {
  key: string;
  state: MathJaxLowerTexState;
};

const engineEntryMap = new Map<string, EngineEntry>();

/** 获取或创建按有效 extension 集合分桶的共享 MathJax 引擎条目 */
const getOrCreateEngineEntry = (extensions: Array<MathJaxExtension>, engineKey: string): EngineEntry => {
  const cachedEntry = engineEntryMap.get(engineKey);
  if (cachedEntry) return cachedEntry;

  const engineEntry: EngineEntry = {
    promise: createMathJaxEngine({
      extensions,
    }),
    diagnosticReported: false,
  };
  engineEntry.promise = engineEntry.promise.catch(error => {
    if (engineEntryMap.get(engineKey) === engineEntry) engineEntryMap.delete(engineKey);
    throw error;
  });
  engineEntryMap.set(engineKey, engineEntry);

  return engineEntry;
};

/**
 * 按有效配置共享 MathJax engine，并异步创建当前组件的 lowerer
 * @description 接收与根入口工厂一致的 MathJax 配置，复用同一有效扩展集合的引擎，并返回可判别的初始化状态。ready 状态中的 lowerer 应传入 `Layout` 等 React authoring 入口；本 Hook 不渲染公式，也不处理应用级错误界面
 * @param options 控制 MathJax 扩展和 lowering 诊断的可选配置
 * @returns 当前组件对应配置的 MathJax lowerer 初始化状态
 * @example
 * ```tsx
 * import type { FC } from 'react';
 *
 * import { Layout, Node } from '@retikz/react';
 * import { MathJaxProfile } from '@retikz/tex';
 * import { useLowerTex } from '@retikz/tex/react';
 *
 * const Formula: FC = () => {
 *   const lowerTexState = useLowerTex({ profile: MathJaxProfile.Math });
 *   if (lowerTexState.status !== 'ready') return null;
 *
 *   return (
 *     <Layout compile={{ lowerTex: lowerTexState.lowerTex }}>
 *       <Node position={[0, 0]}>{'$x^2$'}</Node>
 *     </Layout>
 *   );
 * };
 * ```
 */
export const useLowerTex = (options?: MathJaxLowerTexOptions): MathJaxLowerTexState => {
  const engineKey = resolveMathJaxExtensions(options).join(',');
  const optionsRef = useRef(options);
  const [stateEntry, setStateEntry] = useState<TexLoweringStateEntry>(() => ({
    key: engineKey,
    state: { status: 'loading' },
  }));

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    let isEffectActive = true;
    const extensions = engineKey.length === 0 ? [] : (engineKey.split(',') as Array<MathJaxExtension>);
    setStateEntry(previous =>
      previous.key === engineKey && previous.state.status === 'loading'
        ? previous
        : { key: engineKey, state: { status: 'loading' } },
    );

    const engineEntry = getOrCreateEngineEntry(extensions, engineKey);
    void engineEntry.promise
      .then(engine => {
        if (!isEffectActive) return;

        setStateEntry({
          key: engineKey,
          state: {
            status: 'ready',
            lowerTex: createLowerTex(engine, {
              onDiagnostic: diagnostic => optionsRef.current?.onDiagnostic?.({ ...diagnostic }),
            }),
          },
        });
      })
      .catch(error => {
        if (!isEffectActive) return;

        const diagnostic: TexLoweringDiagnostic = {
          kind: 'engine-error',
          source: '',
          message: safeThrownDetail(error),
        };
        setStateEntry({ key: engineKey, state: { status: 'error', diagnostic } });
        if (engineEntry.diagnosticReported) return;

        const currentOptions = optionsRef.current;
        if (!currentOptions?.onDiagnostic) return;

        engineEntry.diagnosticReported = true;
        currentOptions.onDiagnostic({ ...diagnostic });
      });

    return () => {
      isEffectActive = false;
    };
  }, [engineKey]);

  return stateEntry.key === engineKey ? stateEntry.state : { status: 'loading' };
};
