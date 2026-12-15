import type { InputTableDetailColumn } from '@retikz/table';
import type { FC } from 'react';

import { TableDisplayName } from '../display-name';

/** `<DetailColumn>` 列声明组件的属性 */
export type DetailColumnProps = InputTableDetailColumn;

/** 在 `<DetailTable>` 子节点中声明单个明细列 */
export const DetailColumn: FC<DetailColumnProps> = () => null;
DetailColumn.displayName = TableDisplayName.DetailColumn;
