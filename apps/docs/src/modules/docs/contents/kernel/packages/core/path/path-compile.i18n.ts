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
    resDesc: '已绑定 PathDefinition 的规范路径',
    ctxDesc: '目标求值、文本测量与资源登记能力',
    prepDesc: '调用方注入的可复用分片',
    cpDesc: '串联布局核验、短路跳过与受控发射',
    cpBody: [
      { id: 'pc-bind', label: 'layoutPath', value: '核验 prepared、绑定目标并求局部占位' },
      'prepared.emit 命中或 layout 为 null 时直接返回',
      { id: 'pc-host', label: 'emitDefinedPath', value: '消费同一 selection 执行绘制并包装输出' },
    ],
    bindDesc: '仅求目标绑定、占位点与宿主变换，不登记绘制资源',
    bindBody: [
      { label: 'bindPathTargets', value: '复用或按 PropertyPath 绑定步骤目标' },
      { label: 'createPathLayoutContext', value: '提供 strokeGeometry / materialize / layoutStroke' },
      { label: 'definition.layout', value: '校验点集、冻结 transforms 并登记 selection' },
    ],
    hostDesc: '派生发射上下文、按需物化部件并核验图元与资源',
    hostBody: [
      { label: 'PathDefinitionEmitContext', value: '懒加载 appearance 并按 selection 验真 emitPart' },
      { label: 'definition.emit', value: '调用内置 stroke 或自定义路径绘制' },
      { label: 'snapshot & wrap', value: '校验资源白名单/clip 并复用 transforms 包装' },
    ],
    outDesc: '目标绑定、快照图元与描边分片',
  },
  en: {
    resDesc: 'Bound PathDefinition & canon',
    ctxDesc: 'Target, text & paint context',
    prepDesc: 'Caller-supplied slices',
    cpDesc: 'Orchestrate layout checks, short-circuits & emit',
    cpBody: [
      { id: 'pc-bind', label: 'layoutPath', value: 'Validate prepared, bind targets & compute layout' },
      'Return early on prepared.emit hit or null layout',
      { id: 'pc-host', label: 'emitDefinedPath', value: 'Emit from the same selection & wrap output' },
    ],
    bindDesc: 'Resolve targets, bounds & host transforms without paint',
    bindBody: [
      { label: 'bindPathTargets', value: 'Reuse or bind step targets by PropertyPath' },
      { label: 'createPathLayoutContext', value: 'Expose strokeGeometry / materialize / layoutStroke' },
      { label: 'definition.layout', value: 'Snapshot points, freeze transforms & selection' },
    ],
    hostDesc: 'Derive emit context, materialize parts & guard output',
    hostBody: [
      { label: 'PathDefinitionEmitContext', value: 'Lazy appearance & selection-checked emitPart' },
      { label: 'definition.emit', value: 'Run builtin stroke or custom kind emitter' },
      { label: 'snapshot & wrap', value: 'Allowlist resources/clips & reuse transforms' },
    ],
    outDesc: 'Targets, snapshots & slices',
  },
};
