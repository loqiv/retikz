import type { FunctionBodyItem } from '@retikz/standard/block';

import type { Lang } from '@/i18n';

/** Path 编译与宿主协议 Block 流程图的多语言文本 */
export const pathCompileI18n: Record<
  Lang,
  {
    resDesc: string;
    ctxDesc: string;
    prepDesc: string;
    cpDesc: string;
    cpBody: ReadonlyArray<FunctionBodyItem<never>>;
    bindDesc: string;
    bindBody: ReadonlyArray<FunctionBodyItem<never>>;
    hostDesc: string;
    hostBody: ReadonlyArray<FunctionBodyItem<never>>;
    outDesc: string;
  }
> = {
  zh: {
    resDesc: '已绑定装饰定义的规范路径',
    ctxDesc: '目标求值、文本测量与资源登记能力',
    prepDesc: '调用方注入的可复用分片',
    cpDesc: '串联布局核验、短路跳过与图元绘制',
    cpBody: [
      { id: 'pc-bind', label: 'layoutPath', value: '核验 prepared、绑定目标并求局部布局' },
      { id: 'pc-host', label: 'emitPath', value: '按需短路或执行三路绘制并包装输出' },
    ],
    bindDesc: '仅求目标绑定、占位点与宿主变换，不登记绘制资源',
    bindBody: [
      { label: 'bindPathTargets', value: '复用或按 PropertyPath 绑定步骤目标' },
      { label: 'lowerPathGeometry / lowerPathBody', value: '降级几何、计算装饰与主线裁切' },
      { label: 'projectPathTransforms', value: '计算占位点、冻结 transforms 并写入私有 WeakMap' },
    ],
    hostDesc: '生成三路路径图元并套用宿主身份与变换',
    hostBody: [
      { label: 'emitPathLabels / Marks / Arrows', value: '按需绘制 body/arrows、labels 与 marks' },
      { label: 'wrapPathPrimitiveOutput', value: '复用冻结 transforms 副本包装身份与元数据' },
    ],
    outDesc: '目标绑定、布局切片与绘制分片',
  },
  en: {
    resDesc: 'Bound decorations & canonical path',
    ctxDesc: 'Target, text & paint context',
    prepDesc: 'Caller-supplied slices',
    cpDesc: 'Orchestrate layout checks, short-circuits & emit',
    cpBody: [
      { id: 'pc-bind', label: 'layoutPath', value: 'Validate prepared, bind targets & compute layout' },
      { id: 'pc-host', label: 'emitPath', value: 'Short-circuit or emit 3 lanes & wrap output' },
    ],
    bindDesc: 'Resolve targets, bounds & host transforms without paint',
    bindBody: [
      { label: 'bindPathTargets', value: 'Reuse or bind step targets by PropertyPath' },
      { label: 'lowerPathGeometry / lowerPathBody', value: 'Lower geometry, decorations & body splits' },
      { label: 'projectPathTransforms', value: 'Freeze bounds & transforms into private WeakMap' },
    ],
    hostDesc: 'Emit path lanes & apply host identity and transforms',
    hostBody: [
      { label: 'emitPathLabels / Marks / Arrows', value: 'Emit body/arrows, labels & marks on demand' },
      { label: 'wrapPathPrimitiveOutput', value: 'Clone frozen transforms, attach identity & meta' },
    ],
    outDesc: 'Targets, layout & emit slices',
  },
};
