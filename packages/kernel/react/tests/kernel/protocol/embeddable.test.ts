import type { InputEmbedAdapter } from '@retikz/vanilla';
import type { FC } from 'react';
import { describe, expect, it } from 'vitest';

import type { ReactEmbeddableComponent, ReactInputEmbedContext, ReactInputEmbedPropsFactory } from '../../../src';
import { createInputEmbedProps, readInputEmbedAdapter } from '../../../src/shared';

const makeAdapter = (kind: string): InputEmbedAdapter => ({
  kind,
  lower: () => ({
    node: { type: 'node', id: 'n', position: [0, 0] },
    providerDependencies: { roots: [], providers: [] },
  }),
});

/** 构造一个带可嵌入静态标记的 FC-like 函数 */
const markedComponent = (displayName: string, adapter?: InputEmbedAdapter) => {
  const fn = () => null;
  fn.displayName = displayName;
  Object.assign(fn, { isTier2Embeddable: true, inputEmbedAdapter: adapter });

  return fn;
};

describe('readInputEmbedAdapter', () => {
  it('标记组件返回静态 Vanilla InputEmbedAdapter', () => {
    const adapter = makeAdapter('demo.adapter');
    const fn = markedComponent('dn', adapter);

    expect(readInputEmbedAdapter(fn)).toBe(adapter);
  });

  it('已标记但缺 inputEmbedAdapter → fail-loud throw（含组件名）', () => {
    const fn = markedComponent('MyChart', undefined);

    expect(() => readInputEmbedAdapter(fn)).toThrow(/MyChart/);
  });

  it('未标记普通函数 → 返回 null', () => {
    const fn = () => null;

    expect(readInputEmbedAdapter(fn)).toBeNull();
  });

  it('宿主元素 type→ 返回 null', () => {
    expect(readInputEmbedAdapter('div')).toBeNull();
  });

  it('ReactEmbeddableComponent 覆盖透传与自定义 createInputEmbedProps 两种协议形态', () => {
    type PassthroughProps = Readonly<{ label: string; itemKey?: string }>;
    type CustomProps = Readonly<{ count: number; itemKey?: string }>;
    type CustomInput = Readonly<{ total: number; key?: string; embedId: string }>;

    const passthroughAdapter = makeAdapter('demo.passthrough');
    const PassthroughBase: FC<PassthroughProps> = () => null;
    const PassthroughComponent = PassthroughBase as ReactEmbeddableComponent<PassthroughProps>;
    PassthroughComponent.isTier2Embeddable = true;
    PassthroughComponent.inputEmbedAdapter = passthroughAdapter;

    const customAdapter: InputEmbedAdapter<CustomInput> = {
      kind: 'demo.custom',
      lower: () => ({
        node: { type: 'node', id: 'c', position: [0, 0] },
        providerDependencies: { roots: [], providers: [] },
      }),
    };
    const buildCustomInput: ReactInputEmbedPropsFactory<CustomInput> = (props, context) => ({
      total: Number(props.count) * 2,
      ...(typeof props.key === 'string' ? { key: props.key } : {}),
      embedId: context.id,
    });
    const CustomBase: FC<CustomProps> = () => null;
    const CustomComponent = CustomBase as ReactEmbeddableComponent<
      CustomProps,
      CustomInput,
      InputEmbedAdapter<CustomInput>
    >;
    CustomComponent.isTier2Embeddable = true;
    CustomComponent.inputEmbedAdapter = customAdapter;
    CustomComponent.createInputEmbedProps = buildCustomInput;

    const context: ReactInputEmbedContext = { id: 'embed-1', kind: 'demo.custom' };

    expect(readInputEmbedAdapter(PassthroughComponent)).toBe(passthroughAdapter);
    expect(createInputEmbedProps(PassthroughComponent, { label: 'hello', itemKey: 'p1' }, context)).toEqual({
      label: 'hello',
      key: 'p1',
    });

    expect(readInputEmbedAdapter(CustomComponent)).toBe(customAdapter);
    expect(createInputEmbedProps(CustomComponent, { count: 3, itemKey: 'c1' }, context)).toEqual({
      total: 6,
      key: 'c1',
      embedId: 'embed-1',
    });
  });
});
