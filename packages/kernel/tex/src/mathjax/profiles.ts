import { MATHJAX_EXTENSION_ORDER, MathJaxProfile } from './constants';
import type { MathJaxExtension } from './constants';
import type { MathJaxEngineOptions } from './types';

/** 将 profile 与追加项展开为按稳定顺序去重的有效扩展 */
export const resolveMathJaxExtensions = (options?: MathJaxEngineOptions): Array<MathJaxExtension> => {
  const profile = options?.profile ?? MathJaxProfile.Base;
  if (profile === MathJaxProfile.Math) return [...MATHJAX_EXTENSION_ORDER];

  const extra = options?.extensions;
  if (!extra || extra.length === 0) return [];

  const requested = new Set<MathJaxExtension>(extra);
  return MATHJAX_EXTENSION_ORDER.filter(extension => requested.has(extension));
};

const configurationLoaders = {
  ams: () => import('mathjax-full/js/input/tex/ams/AmsConfiguration.js'),
  newcommand: () => import('mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js'),
  boldsymbol: () => import('mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'),
  braket: () => import('mathjax-full/js/input/tex/braket/BraketConfiguration.js'),
  cancel: () => import('mathjax-full/js/input/tex/cancel/CancelConfiguration.js'),
  cases: () =>
    Promise.all([
      import('mathjax-full/js/input/tex/empheq/EmpheqConfiguration.js'),
      import('mathjax-full/js/input/tex/cases/CasesConfiguration.js'),
    ]),
  centernot: () => import('mathjax-full/js/input/tex/centernot/CenternotConfiguration.js'),
  mathtools: () => import('mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js'),
  color: () => import('mathjax-full/js/input/tex/color/ColorConfiguration.js'),
} satisfies Record<MathJaxExtension, () => Promise<unknown>>;

/** 以字面量 dynamic import 并行加载选中扩展的 MathJax configuration */
export const loadMathJaxConfigurations = async (extensions: Array<MathJaxExtension>): Promise<void> => {
  if (extensions.length === 0) return;
  await Promise.all(extensions.map(extension => configurationLoaders[extension]()));
};
