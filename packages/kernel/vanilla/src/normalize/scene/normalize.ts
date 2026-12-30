import type { IRScene } from '@retikz/core';
import { CURRENT_IR_VERSION } from '@retikz/core';

import { normalizeChildList } from './children';
import { createSceneNormalizeState } from './context';
import { pruneUndefinedPlainProperties } from './prune';
import type { InputScene, SceneNormalizationResult } from './types';

/** 通过版本字段区分已类型化的作者输入与 Core IR */
export const isInputScene = (input: InputScene | IRScene): input is InputScene => input.version === undefined;

/** 将 InputScene 一次性归一为唯一 Source IR 与 contribution */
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
