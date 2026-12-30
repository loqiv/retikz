import type { IRScene } from '@retikz/core';
import { CURRENT_IR_VERSION } from '@retikz/core';

import { normalizeChildList } from './children';
import { createSceneNormalizeState } from './context';
import { pruneUndefinedPlainProperties } from './prune';
import type { InputScene, SceneNormalizationResult } from './types';

/** 通过版本字段区分已类型化的作者输入与 Core IR */
export const isInputScene = (input: InputScene | IRScene): input is InputScene => input.version === undefined;

/**
 * 将作者声明式 `InputScene` 一次性归一化为唯一的 Core `IRScene` 与嵌套能力贡献
 * @param scene 作者声明式场景输入
 * @returns 归一化后的 IR、嵌套扩展贡献列表、可选的复合组件运行时输入绑定及作者注解位点
 * @throws 嵌入适配器降低失败或输入结构不合法时抛出 `RetikzVanillaError`（保留原始 `cause`）
 */
export const normalizeScene = (scene: InputScene): SceneNormalizationResult => {
  const state = createSceneNormalizeState();
  if (scene.authoring !== undefined)
    state.authoringSites.push({ kind: 'scene', sourcePath: '', type: 'scene', authoring: scene.authoring });

  const children = normalizeChildList(scene.children, state, {
    path: [],
    runtimePath: ['children'],
    sourcePrefix: '',
    sourceSegments: [],
  });

  const { type, theme, viewBox, animations } = scene;

  const ir: IRScene = {
    type,
    version: CURRENT_IR_VERSION,
    children,
    ...(theme === undefined ? {} : { theme }),
    ...(viewBox === undefined ? {} : { viewBox }),
    ...(animations === undefined ? {} : { animations }),
  };

  return {
    ir: pruneUndefinedPlainProperties(ir),
    contributions: state.contributions,
    ...(state.runtimeInputs.length === 0 ? {} : { runtimeInputs: state.runtimeInputs }),
    authoringSites: state.authoringSites,
  };
};
