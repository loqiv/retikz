/** 拓扑身份绑定流程图的双语标签 */
export const topologyBindingFlowI18n = {
  zh: {
    templateGroup: '版本无关路径模板（captureScene）',
    named: ['稳定具名实体', '[...parent, kind, id]'],
    candidate: ['匿名 / 生成 / 重名实体', '[...parent, "candidate", null, kind, index]'],
    resolver: ['绑定提交基线 / 版本', 'createSceneBindingResolver(tag)'],
    revision: ['提交基线 / 版本', 'baseline / revision'],
    topology: ['最终图元拓扑表', 'SceneOccurrence[] · SceneIdentity'],
  },
  en: {
    templateGroup: 'Revision-agnostic templates (captureScene)',
    named: ['Stable named owner', '[...parent, kind, id]'],
    candidate: ['Anonymous / generated / duplicate', '[...parent, "candidate", null, kind, index]'],
    resolver: ['Bind commit tag', 'createSceneBindingResolver(tag)'],
    revision: ['Commit baseline / rev', 'baseline / revision'],
    topology: ['Final primitive topology', 'SceneOccurrence[] · SceneIdentity'],
  },
} as const;
