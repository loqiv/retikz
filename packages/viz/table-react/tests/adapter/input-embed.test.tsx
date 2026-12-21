import type { ReactEmbeddableComponent } from '@retikz/react';
import { createManualTableIR } from '@retikz/table';
import type { InputTableEmbed } from '@retikz/table-vanilla';
import { tableInputEmbedAdapter } from '@retikz/table-vanilla';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { DetailTable, ManualTable, Table } from '../../src';

/** 读取 React Table 组件交给 Vanilla 的唯一输入 */
const inputOf = <TProps,>(
  component: ReactEmbeddableComponent<TProps, InputTableEmbed, InputEmbedAdapter<InputTableEmbed>> & {
    createInputEmbedProps: (props: Readonly<Record<string, unknown>>) => InputTableEmbed;
  },
  props: TProps,
): InputTableEmbed => {
  if (component.inputEmbedAdapter !== tableInputEmbedAdapter) {
    throw new Error('expected the shared Table Vanilla adapter');
  }

  return component.createInputEmbedProps(props as Readonly<Record<string, unknown>>);
};

describe('Table React InputEmbed 路由', () => {
  it('将所有 React 编写条目映射到共享 Table Vanilla 适配器', () => {
    const spec = createManualTableIR({ id: 'generic', rows: [['Ada']] });
    const generic = inputOf(Table, { spec });
    const detail = inputOf(DetailTable, {
      id: 'detail',
      dataReference: 'people',
      rows: [{ name: 'Grace' }],
      columns: [{ id: 'name', field: 'name' }],
    });
    const manual = inputOf(ManualTable, { id: 'manual', rows: [[98]] });

    expect(generic).not.toHaveProperty('spec');
    expect(generic).toMatchObject({
      table: spec,
    });
    expect(detail).toMatchObject({
      table: {
        kind: 'detail',
        input: { id: 'detail', dataReference: 'people', columns: [{ id: 'name', field: 'name' }] },
      },
    });
    expect(manual).toMatchObject({
      table: { kind: 'manual', input: { id: 'manual', rows: [[98]] } },
    });
  });

  it('DetailTable 与 ManualTable 通过 itemKey 透传到 IR key', () => {
    const detail = inputOf(DetailTable, {
      itemKey: 'detail-key',
      dataReference: 'people',
      rows: [{ name: 'Grace' }],
      columns: [{ id: 'name', field: 'name' }],
    });
    const manual = inputOf(ManualTable, { itemKey: 'manual-key', rows: [[98]] });

    expect(detail).toMatchObject({
      table: { kind: 'detail', input: { key: 'detail-key' } },
    });
    expect(manual).toMatchObject({
      table: { kind: 'manual', input: { key: 'manual-key' } },
    });
  });
});
