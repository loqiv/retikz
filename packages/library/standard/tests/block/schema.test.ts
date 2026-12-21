import { describe, expect, it } from 'vitest';

import {
  BlockPartSchema,
  BlockSchema,
  ClassBlockSchema,
  CodeEntitySchema,
  FunctionBlockSchema,
  InstanceBlockSchema,
  ObjectBlockSchema,
  TypeBlockSchema,
  blockDefinitions,
  createBlock,
  createBlockField,
  createBlockHeader,
  createBlockLogicSection,
  createBlockSection,
  createBlockTitle,
  createClassBlock,
  createFunctionBlock,
  createInstanceBlock,
  createObjectBlock,
  createTypeBlock,
} from '../../src/block';

describe('Block 与代码实体 Schema 契约', () => {
  it('仅持久化声明：角色、顺序、显式身份和普通绘图可往返，预设分区与显式标题等价', () => {
    const title = createBlockTitle({ text: 'T' });
    const drawing = { type: 'node' as const, text: 'slot' };
    const source = createBlock({
      color: 'teal',
      children: [
        createBlockHeader({ prefix: drawing, children: [title] }),
        createBlockLogicSection({ id: 'logic', children: [createBlockField({ value: 'run' })] }),
      ],
    });
    const saved = JSON.parse(JSON.stringify(source));
    expect(saved).toEqual({
      namespace: 'standard',
      type: 'block',
      color: 'teal',
      children: [
        {
          namespace: 'standard',
          type: 'blockHeader',
          prefix: drawing,
          children: [{ namespace: 'standard', type: 'blockTitle', text: 'T' }],
        },
        {
          namespace: 'standard',
          type: 'blockSection',
          title: 'Logic',
          id: 'logic',
          children: [{ namespace: 'standard', type: 'blockField', value: 'run' }],
        },
      ],
    });
    expect(BlockSchema.safeParse(saved).success).toBe(true);
    expect(createBlockSection({ title: 'Logic' })).toEqual(createBlockLogicSection());
  });

  it.each([
    { type: 'blockField', value: 'v', columnRatio: [0, 1] },
    { type: 'blockSection', columnRatio: [1] },
    { type: 'blockSection', prefix: { type: 'node' } },
  ])('拒绝非法列比例或跨角色槽位 %o', props => {
    const child = { namespace: 'standard', ...props };
    expect(BlockPartSchema.safeParse(child).success).toBe(false);
    expect(BlockSchema.safeParse(createBlock({ children: [child] })).success).toBe(false);
  });

  it.each(blockDefinitions)('按组件类型注册并判别校验 $type', definition => {
    const literal = { namespace: 'standard', type: definition.type };
    const source =
      definition.type === 'blockField'
        ? { ...literal, value: 'v' }
        : definition.type === 'blockTitle' || definition.type === 'blockDescription'
          ? { ...literal, text: 't' }
          : literal;
    expect(definition.schema.parse(source)).toEqual(source);
    expect(definition.schema.safeParse({ ...source, type: 'node' }).success).toBe(false);
  });

  it('Object/Type/Class/Instance Schema 校验互斥形态、重复 sectionOrder 与 constructor 分区键', () => {
    const obj = createObjectBlock({
      name: 'cfg',
      attributes: [{ name: 'retry', value: 3 }],
      sectionOrder: ['attributes', 'methods'],
    });
    expect(ObjectBlockSchema.parse(obj)).toEqual(obj);
    expect(ObjectBlockSchema.safeParse({ ...obj, sectionOrder: ['attributes', 'attributes'] }).success).toBe(false);

    const exprType = createTypeBlock({ name: 'Status', definition: 'ok | fail' });
    const structType = createTypeBlock({ name: 'User', attributes: [{ name: 'id', type: 'string' }] });
    expect(TypeBlockSchema.parse(exprType)).toEqual(exprType);
    expect(TypeBlockSchema.parse(structType)).toEqual(structType);
    // TypeBlock 表达式形态与结构形态互斥
    expect(TypeBlockSchema.safeParse({ ...exprType, attributes: [{ name: 'id', type: 'string' }] }).success).toBe(
      false,
    );

    const cls = createClassBlock({
      name: 'Store',
      constructor: [{ params: [{ name: 'size', type: 'number' }] }],
      sectionIds: { constructor: 'ctor-sec', methods: 'methods-sec' },
      sectionOrder: ['constructor', 'methods'],
    });
    expect(ClassBlockSchema.parse(cls)).toEqual(cls);
    expect(CodeEntitySchema.parse(cls)).toEqual(cls);
    // 普通对象无显式 constructor 键时不因原型链 constructor 属性报错
    expect(ClassBlockSchema.safeParse(createClassBlock({ name: 'Plain', sectionIds: { methods: 'm' } })).success).toBe(
      true,
    );
    expect(ClassBlockSchema.safeParse({ ...cls, sectionOrder: ['methods', 'methods'] }).success).toBe(false);

    const inst = createInstanceBlock({
      name: 'store',
      className: 'Store',
      constructors: [{ params: ['64'] }],
      sectionOrder: ['constructors', 'attributes'],
    });
    expect(InstanceBlockSchema.parse(inst)).toEqual(inst);
    expect(InstanceBlockSchema.safeParse({ ...inst, sectionOrder: ['attributes', 'attributes'] }).success).toBe(false);
  });

  it('FunctionBlockSchema 校验混合结构化 body 行、多 section 分组并拒绝与 body.sections 冲突的分区属性', () => {
    const mixed = createFunctionBlock({
      name: 'resolveNode',
      body: [
        '先合并作用域默认值',
        { id: 'shapeStep', label: 'resolveNodeShape', value: '绑定视觉形状' },
        { id: 'noteStep', value: '省略 label 时保留值与连线 id', direction: 'column' },
        { type: 'node', position: [0, 0], text: 'nested' },
      ],
    });
    expect(FunctionBlockSchema.parse(JSON.parse(JSON.stringify(mixed)))).toEqual(mixed);

    const sectioned = createFunctionBlock({
      name: 'resolveNode',
      body: {
        sections: [
          { id: 's1', title: '1. 颜色', items: ['解析主色与对比文字色'] },
          {
            id: 's2',
            footnote: '注: 源码简化',
            fieldDirection: 'column',
            items: [
              { id: 'shapeField', label: 'resolveNodeShape', value: '绑定形状并折入 scale' },
              { type: 'node', position: [0, 0], text: 'diagram' },
            ],
          },
        ],
      },
    });
    expect(FunctionBlockSchema.parse(JSON.parse(JSON.stringify(sectioned)))).toEqual(sectioned);

    for (const conflictKey of ['sectionIds', 'sectionTitles', 'sectionFootnotes'] as const) {
      const parsed = FunctionBlockSchema.safeParse({
        namespace: 'standard',
        type: 'functionBlock',
        name: 'conflict',
        [conflictKey]: { body: 'x' },
        body: { sections: [{ items: ['ok'] }] },
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) expect(parsed.error.issues[0]?.path).toEqual([conflictKey, 'body']);
    }
  });
});
