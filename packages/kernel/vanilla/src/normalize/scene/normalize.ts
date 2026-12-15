import type { CompositeInputBinding, CoreProviderContribution, IRChild, IRScene } from '@retikz/core';
import { CURRENT_IR_VERSION } from '@retikz/core';

import { normalizeChild } from './children';
import type { SceneNormalizeContext } from './context';
import { pruneUndefinedPlainProperties } from './prune';
import type { InputAuthoringSite, InputScene, SceneNormalizationResult } from './types';

/** 通过版本字段区分已类型化的作者输入与 Core IR */
export const isInputScene = (input: InputScene | IRScene): input is InputScene => input.version === undefined;

/** 将 InputScene 一次性归一为唯一 Source IR 与 contribution */
export const normalizeScene = (scene: InputScene): SceneNormalizationResult => {
  const contributions: Array<CoreProviderContribution> = [];
  const runtimeInputs: Array<CompositeInputBinding> = [];
  const authoringSites: Array<InputAuthoringSite> = [];
  if (scene.authoring !== undefined)
    authoringSites.push({ kind: 'scene', sourcePath: '', type: 'scene', authoring: scene.authoring });

  const context: SceneNormalizeContext = {
    path: [],
    contributions,
    runtimeInputs,
    runtimePath: ['children', 0],
    sourcePrefix: '',
    sourceSegments: [0],
    authoringSites,
  };

  const count = scene.children.length;
  const children = new Array<IRChild>(count);
  for (let index = 0; index < count; index++) {
    context.runtimePath[1] = index;
    context.sourceSegments[0] = index;
    children[index] = normalizeChild(scene.children[index], context);
  }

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
    contributions,
    ...(runtimeInputs.length === 0 ? {} : { runtimeInputs }),
    authoringSites,
  };
};
