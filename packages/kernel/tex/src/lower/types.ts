import type { TexLoweringDiagnostic } from '../svg';

export type { TexLoweringDiagnostic };

/**
 * TeX 公式转换器配置
 * @description 控制 `createLowerTex` 与 `createMathJaxLowerTex` 在初始化或公式转换失败时如何向外报告诊断，不影响解析或缓存行为
 */
export type TexLoweringOptions = {
  /** 每次引擎初始化或公式转换失败时接收一次诊断，供应用记录、提示或上报 */
  onDiagnostic?: (diagnostic: TexLoweringDiagnostic) => void;
};
