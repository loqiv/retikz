import { RetikzTexError, RetikzTexErrorCode } from '../error';
import type { MathJaxExtension } from './constants';
import { loadMathJaxConfigurations, resolveMathJaxExtensions } from './profiles';
import type { MathJaxEngineOptions, MathJaxSvgEngine } from './types';

type LiteAdaptor = { outerHTML: (node: unknown) => string };

type MathDocument = { convert: (tex: string, options: { display: boolean }) => unknown };

type MathJaxModule = {
  mathjax: {
    document: (documentSource: string, options: { InputJax: unknown; OutputJax: unknown }) => MathDocument;
  };
};

type TexModule = { TeX: new (options: { packages: Array<string> }) => unknown };

type SvgModule = { SVG: new (options: { fontCache: string }) => unknown };

type AdaptorModule = { liteAdaptor: () => LiteAdaptor };

type HandlerModule = { RegisterHTMLHandler: (adaptor: LiteAdaptor) => void };

let sharedLiteAdaptor: LiteAdaptor | undefined;

/**
 * 基于可选依赖 `mathjax-full` 创建同步 TeX 转 SVG 引擎
 * @description 异步加载并配置 `mathjax-full`，返回可供 `createLowerTex` 反复同步调用的引擎；仅负责将 TeX 转为 SVG，不含路径展开或结果缓存
 * @param options 控制内置配置档与附加 TeX 扩展的可选配置
 * @returns 初始化完成后兑现为同步 `MathJaxSvgEngine` 的 Promise
 * @throws 模块加载或引擎初始化失败时拒绝 Promise，抛出 `RetikzTexError` 并保留原始 `cause`
 * @remarks 使用字面量动态导入以支持打包器分包；启用 `fontCache: 'none'` 使字形以内联路径输出
 * @example
 * ```ts
 * import { createMathJaxEngine, MathJaxExtension } from '@retikz/tex';
 *
 * const engine = await createMathJaxEngine({
 *   extensions: [MathJaxExtension.Ams],
 * });
 * const svg = engine.convert('\\frac{1}{2}', { display: false });
 * ```
 */
export const createMathJaxEngine = async (options?: MathJaxEngineOptions): Promise<MathJaxSvgEngine> => {
  // 根据有效 extension 集合生成 MathJax TeX package 顺序
  const getMathJaxPackages = (extensions: Array<MathJaxExtension>): Array<string> => {
    const packages = ['base'];

    for (const extension of extensions) {
      if (extension === 'cases') packages.push('empheq');
      packages.push(extension);
    }

    return packages;
  };

  const extensions = resolveMathJaxExtensions(options);

  try {
    const [mathJaxModule, tex, svg, adaptorModule, handlerModule] = await Promise.all([
      import('mathjax-full/js/mathjax.js') as Promise<MathJaxModule>,
      import('mathjax-full/js/input/tex.js') as Promise<TexModule>,
      import('mathjax-full/js/output/svg.js') as Promise<SvgModule>,
      import('mathjax-full/js/adaptors/liteAdaptor.js') as Promise<AdaptorModule>,
      import('mathjax-full/js/handlers/html.js') as unknown as Promise<HandlerModule>,
      loadMathJaxConfigurations(extensions),
    ]);

    let adaptor = sharedLiteAdaptor;
    if (adaptor === undefined) {
      adaptor = adaptorModule.liteAdaptor();
      handlerModule.RegisterHTMLHandler(adaptor);
      sharedLiteAdaptor = adaptor;
    }
    const packages = getMathJaxPackages(extensions);
    const svgOutput = new svg.SVG({ fontCache: 'none' });
    const createDocument = (): MathDocument =>
      mathJaxModule.mathjax.document('', {
        InputJax: new tex.TeX({ packages }),
        OutputJax: svgOutput,
      });
    // 初始化阶段先建立一份文档以在 createMathJaxEngine 时立即暴露配置/构造异常，并复用于首次转换；后续每次转换新建独立 TeX 输入状态隔离宏定义
    let initialDocument: MathDocument | undefined = createDocument();

    return {
      convert: (texSource, convertOptions) => {
        const mathDocument = initialDocument ?? createDocument();
        initialDocument = undefined;
        return adaptor.outerHTML(mathDocument.convert(texSource, { display: convertOptions.display }));
      },
    };
  } catch (error) {
    if (error instanceof RetikzTexError) throw error;
    throw new RetikzTexError(
      RetikzTexErrorCode.MathJax,
      '@retikz/tex: failed to initialize MathJax; verify that a compatible "mathjax-full" version is installed and inspect the error cause.',
      { cause: error },
    );
  }
};
