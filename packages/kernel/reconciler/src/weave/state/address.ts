import type { PropertyPath } from '@retikz/foundation';
import { isPropertyPathEqual } from '@retikz/foundation';

import { buildCompileChildPath } from '../../execute';
import type { WeaveEntry, WeaveRoot, WeaveScopeEntry } from '../shared';
import { WeaveLookup } from './lookup';
import { WeaveNameIndex } from './namespace';
import type { WeaveTransaction } from './transaction';

/** 作者声明的派生寻址索引；普通属性更新保持索引身份，结构变动才重建 */
export type WeaveAddressIndex = Readonly<{
  /** 条目到当前作者声明地址的派生映射 */
  paths: WeaveLookup<WeaveEntry, PropertyPath>;
  /** 保留声明阶段可见性的名称查询 */
  names: WeaveNameIndex;
}>;

/** 构建或增量刷新作者声明寻址索引 */
export const buildWeaveAddressIndex = (
  root: WeaveRoot,
  transaction: WeaveTransaction,
  delta?: {
    previous?: WeaveAddressIndex;
    changed?: ReadonlySet<WeaveEntry>;
    removed?: ReadonlySet<WeaveEntry>;
    structure?: { parent: WeaveRoot | WeaveScopeEntry; index: number };
    moved?: (entry: WeaveEntry) => void;
  },
): WeaveAddressIndex => {
  const previous = delta?.previous;
  const changed = delta?.changed ?? new Set<WeaveEntry>();
  const removed = delta?.removed ?? new Set<WeaveEntry>();
  const structure = delta?.structure;
  const moved = delta?.moved;
  const paths = new WeaveLookup(previous?.paths);
  const touched = new Set(changed);
  for (const entry of removed) paths.delete(entry);
  const visitChildren = (parent: WeaveRoot | WeaveScopeEntry, prefix: PropertyPath, startIndex = 0) => {
    const children = transaction.readState(parent).children;
    for (let index = startIndex; index < children.length; index++) {
      const entry = children[index];
      const path = buildCompileChildPath(prefix, index);
      if (!isPropertyPathEqual(previous?.paths.get(entry) ?? [], path)) moved?.(entry);
      paths.set(entry, path);
      touched.add(entry);
      if (entry.type === 'scope') visitChildren(entry, path);
    }
  };
  if (previous === undefined) {
    visitChildren(root, []);
  } else if (structure !== undefined) {
    const prefix = structure.parent.type === 'root' ? [] : paths.get(structure.parent)!;
    visitChildren(structure.parent, prefix, structure.index);
  }
  return {
    paths,
    names: new WeaveNameIndex(paths, previous?.names, touched, removed),
  };
};
