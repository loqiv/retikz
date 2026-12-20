export const autoRegressionFlowI18n = {
  zh: {
    expand: ['展开有序候选列表', 'expandSmoothRegressionMethods（默认 5 种 · 禁止嵌套 auto）'],
    bind: ['分组外预解析并校验实现身份', 'resolveSmoothRegression（definition === impl.definition）'],
    fit: ['单组逐候选同步拟合（fitAutoRegression）', 'fitRegressionOperator（域检查 + 数值求解 + predict 保护）'],
    skip: ['捕获 RegressionNotApplicable', '记录排除原因并继续下一候选（其他异常立即中断）'],
    score: ['原始 y 空间拟合优度评估', 'evaluateDataRegression（缩放 Kahan 求和计算 MSE 与 R²）'],
    pick: ['择优选出最小 MSE 模型', '严格 < 保留声明优先序；全部被排除时聚合原因抛错'],
  },
  en: {
    expand: ['Expand ordered candidate list', 'expandSmoothRegressionMethods (5 defaults · no nested auto)'],
    bind: ['Pre-bind & verify identity once', 'resolveSmoothRegression (definition === impl.definition)'],
    fit: [
      'Per-group candidate loop (fitAutoRegression)',
      'fitRegressionOperator (domain guard + solver + predict guard)',
    ],
    skip: ['Catch RegressionNotApplicable', 'Record exclusion & continue (unexpected errors abort)'],
    score: ['Score in original y space', 'evaluateDataRegression (scaled Kahan MSE & R²)'],
    pick: ['Pick strictly lowest MSE', 'Strict < preserves declaration order; throw if all excluded'],
  },
} as const;
