import type { IRScene, IRScope } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import type { DataLineageOptions, Datasets } from '@retikz/data';
import { SceneReconciler } from '@retikz/reconciler';
import type { CompileOptions } from '@retikz/reconciler';

import type { PreparedPlotData } from '../../contract';
import type { IRPlot } from '../../schemas';
import { PLOT_NAMESPACE, PlotSchema, PlotType } from '../../schemas';
import { lowerPlotCandidate } from './lower';
import type { LoweredPlotCandidate, PlotLowerOptions } from './types';

/** 独立下沉所用的 Core 环境，调用方应与实际绘制保持一致 */
export type PlotCompileEnvironment = {
  /** 根场景的主题输入 */
  theme?: IRScene['theme'];
  /** Plot 所在作用域的继承默认值 */
  defaults?: IRScope['defaults'];
  /** 宿主文字测量、TeX 与主题定义等 Core 编译能力 */
  compile?: Omit<CompileOptions, 'compositeInputs' | 'composites'>;
};

/** 独立入口必须显式选择 Core 环境，空对象表示采用 Core 默认环境 */
export type PlotStandaloneOptions = PlotLowerOptions & {
  /** 本次下沉的 Core 环境 */
  environment: PlotCompileEnvironment;
};

/** 独立编译与下沉的数据和事实收集选项 */
export type LowerStandalonePlotOptions = Readonly<{
  lineageOptions?: DataLineageOptions;
  preparedData?: PreparedPlotData;
  collectFacts?: boolean;
}>;

/** 在一次 Core 编译上下文内完成独立编译与下沉，标签共享宿主环境 */
export const lowerStandalonePlot = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotStandaloneOptions,
  lowerOptions: LowerStandalonePlotOptions = {},
): LoweredPlotCandidate => {
  const { lineageOptions, preparedData, collectFacts = false } = lowerOptions;
  let lowered!: LoweredPlotCandidate;
  const definition = defineComposite({
    namespace: PLOT_NAMESPACE,
    type: PlotType.Plot,
    schema: PlotSchema,
    prepare: (node: IRPlot) => node,
    layout: (node, _, context) => {
      lowered = lowerPlotCandidate(
        node,
        datasets,
        { ...options, textMeasurer: context.measureTextBlock },
        context.theme,
        { lineageOptions, preparedData, collectFacts },
      );
      return {
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
      };
    },
    compose: () => ({ children: [] }),
  });
  (() => {
    const reconciler = new SceneReconciler({
      ...options.environment.compile,
      // 独立 Source 使用显式 preparedData，不能复用宿主 Source 的实例输入绑定
      compositeInputs: undefined,
      composites: [definition],
    });
    try {
      return reconciler.mount({
        version: 1,
        type: 'scene',
        ...(options.environment.theme === undefined ? {} : { theme: options.environment.theme }),
        children:
          options.environment.defaults === undefined
            ? [spec]
            : [{ type: 'scope', defaults: options.environment.defaults, children: [spec] }],
      }).compilation.result;
    } finally {
      reconciler.dispose();
    }
  })();
  return lowered;
};
