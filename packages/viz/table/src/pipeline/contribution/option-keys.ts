import type { TablesLoweringOptions } from '../types';

/** 贡献快照与按注册身份合并共同处理的定义列表 */
export const TABLE_DEFINITION_KEYS = [
  'structureDefinitions',
  'presentationDefinitions',
  'formatterDefinitions',
  'visualScaleDefinitions',
  'tableThemeDefinitions',
  'formatDefinitions',
  'fieldOrderDefinitions',
  'dataTransformDefinitions',
  'dataReducerDefinitions',
  'dataSelectorDefinitions',
  'dataRegressionDefinitions',
  'dataTransformImplementations',
  'dataReducerImplementations',
  'dataSelectorImplementations',
  'dataRegressionImplementations',
] as const satisfies ReadonlyArray<keyof TablesLoweringOptions>;
