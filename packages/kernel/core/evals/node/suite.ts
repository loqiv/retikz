import { parseStaticCssColor } from '@retikz/foundation';
import { toJSONSchema } from 'zod';

import {
  buildSchemaEvalPrompt,
  gradeSchemaAnswer,
  inspectSchemaEvalCoverage,
  isJsonObject,
} from '../../../../../scripts/evals';
import type { SchemaEvalCase, SchemaEvalContract } from '../../../../../scripts/evals';
import type { IRNode } from '../../src';
import { NodeSchema, resolveShapeRegistry, resolveBoundaryRegistry } from '../../src';
import { animationCases } from './cases/animation.eval';
import { identityCases } from './cases/identity.eval';
import { labelCases } from './cases/label.eval';
import { layoutCases } from './cases/layout.eval';
import { paintCases } from './cases/paint.eval';
import { positionCases } from './cases/position.eval';
import { styleCases } from './cases/style.eval';
import { textCases } from './cases/text.eval';
import { transformCases } from './cases/transform.eval';
import { projectNodeAnswer } from './projection';

export type NodeEvalCase = SchemaEvalCase<IRNode>;

const shapes = resolveShapeRegistry();
const boundaries = resolveBoundaryRegistry();

/** 开放引用的内置参数由实际注册项提供；不为题库复制字段定义。 */
export const nodeProviders = (['shape', 'boundary'] as const).flatMap(field =>
  [...(field === 'shape' ? shapes : boundaries).values()].map(({ name, paramsSchema }) => ({
    field,
    name,
    paramsSchema,
    contract: toJSONSchema(paramsSchema, { io: 'input' }),
  })),
);

/** 节点用例按稳定 ID 排序，文件只负责语义分组 */
export const nodeEvalCases: Array<NodeEvalCase> = [
  ...identityCases,
  ...transformCases,
  ...positionCases,
  ...textCases,
  ...styleCases,
  ...paintCases,
  ...layoutCases,
  ...labelCases,
  ...animationCases,
].sort((left, right) => left.id.localeCompare(right.id));

/** 节点专属的校验与颜色等价，不把领域路径放进共享工具 */
const nodeEvalContract: SchemaEvalContract = {
  validate: input => {
    const parsed = NodeSchema.safeParse(input);
    if (!parsed.success) return parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`);
    const errors: Array<string> = [];
    for (const field of ['shape', 'boundary'] as const) {
      const ref = parsed.data[field];
      if (ref === undefined) continue;
      const name = typeof ref === 'string' ? ref : ref.type;
      const definition = (field === 'boundary' ? boundaries.get(name) : undefined) ?? shapes.get(name);
      if (!definition) continue;
      const result = definition.paramsSchema.safeParse(typeof ref === 'string' ? {} : (ref.params ?? {}));
      if (!result.success)
        for (const issue of result.error.issues)
          errors.push(`${field}.params.${issue.path.join('.')}: ${issue.message}`);
    }
    return errors;
  },
  project: projectNodeAnswer,
  isDiscriminator: path => /\.(type|kind|property)$/.test(path),
  equalLeaf: (expected, actual, path) => {
    const colorPath =
      /^\$\.(style|label|text|animations)(\.|\[)/.test(path) && /\.(color|fill|stroke|textColor|value)$/.test(path);
    if (colorPath && typeof expected === 'string' && typeof actual === 'string') {
      const expectedColor = parseStaticCssColor(expected);
      const actualColor = parseStaticCssColor(actual);
      if (expectedColor && actualColor)
        return (['r', 'g', 'b', 'a'] as const).every(
          channel => Math.abs(expectedColor[channel] - actualColor[channel]) <= 1e-6,
        );
    }
    return expected === actual;
  },
};

/** 保留作者输入的默认、省略、引用与描述 */
export const exportNodeEvalContract = (): object => ({
  ...toJSONSchema(NodeSchema, { io: 'input', reused: 'ref' }),
  'x-provider-params': nodeProviders.map(({ field, name, contract }) => ({ field, type: name, params: contract })),
});

/** 判分仅消费原始回答，不抽取、修复或重试 */
export const gradeNodeAnswer = (testCase: NodeEvalCase, answer: string) =>
  gradeSchemaAnswer(testCase, answer, nodeEvalContract);

/** 完整节点契约与当前任务，其他用例属性不得发送给模型 */
export const buildNodeEvalPrompt = (testCase: NodeEvalCase) =>
  buildSchemaEvalPrompt(
    exportNodeEvalContract(),
    testCase,
    '根据所附完整输入 JSON Schema 和当前中文任务，只输出一个完整 Node JSON 对象，不加 Markdown、解释或其他对象。x-provider-params 按字段和类型说明内置引用的 params 约束，不是节点字段。未要求覆盖的设置保持省略；题目要求保留的引用、分支和后备配置不得展开或折叠。',
  );

/** 节点宿主诊断边界和动画公共字段复用策略 */
export const inspectNodeEvalCoverage = () =>
  inspectSchemaEvalCoverage(exportNodeEvalContract(), nodeEvalCases, gradeNodeAnswer, {
    isDiagnosticBranch: properties => isJsonObject(properties.property) && properties.property.const === 'viewBox',
    canShareProperty: entry => entry.path.startsWith('$.animations'),
  });
