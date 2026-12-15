import { describe, expect, it } from 'vitest';

import { buildNodeEvalPrompt, nodeEvalCases } from '../suite';

describe('完整节点契约的被测模型输入', () => {
  it('完整节点提示区分同名外形与连接面，并提供多边形必填参数', () => {
    const prompt = buildNodeEvalPrompt(nodeEvalCases[0]);
    const providers = JSON.parse(prompt!.user).schema['x-provider-params'];
    expect(providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'shape',
          type: 'polygon',
          params: expect.objectContaining({ required: ['sides'] }),
        }),
        expect.objectContaining({ field: 'shape', type: 'ellipse' }),
        expect.objectContaining({ field: 'boundary', type: 'ellipse' }),
      ]),
    );
  });
  it('只含统一指令、完整输入契约和当前任务，不泄漏参考解与判分依据', () => {
    const testCase = {
      ...nodeEvalCases[0],
      id: 'private-id-6abc',
      mustOmit: ['private-rule-6abc'],
      expected: { ...nodeEvalCases[0].expected, meta: { answer: 'private-gold-6abc' } },
    };
    const prompt = buildNodeEvalPrompt(testCase);
    expect(prompt).not.toBeNull();
    const payload = JSON.parse(prompt!.user);
    expect(Object.keys(payload).sort()).toEqual(['schema', 'task']);
    expect(Object.keys(payload.schema.properties)).toHaveLength(19);
    expect(Object.keys(payload.schema.$defs)).toHaveLength(283);
    expect(payload.task).toBe(testCase.task);
    expect(prompt!.system).toContain('只输出一个完整 Node JSON 对象');
    expect(prompt!.user).not.toContain('private-id-6abc');
    expect(prompt!.user).not.toContain('private-rule-6abc');
    expect(prompt!.user).not.toContain('private-gold-6abc');
  });

  it('契约诊断题没有用于模型采样的提示', () => {
    expect(buildNodeEvalPrompt(nodeEvalCases.find(testCase => testCase.diagnostic !== undefined)!)).toBeNull();
  });
});
