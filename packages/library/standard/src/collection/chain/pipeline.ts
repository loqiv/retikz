import type { CompositeLayoutContext, CompositeLayoutRequest, IRPath, IRStep } from '@retikz/core';

import { cellReferenceNode, layoutCells, measureCell } from '../_cell';
import type { CellAnswer, CellPlacement, CellRun } from '../_cell';
import { layoutChainItems } from './layout';
import { resolveChain } from './resolve';
import type { CanonicalChain, CanonicalChainItem } from './resolve';
import type { IRChain } from './schema';
import type { MeasuredChainItem } from './types';

/** 链式集合 `prepare` 阶段产出的原始配置与规范化结果 */
export type ChainStructure = { source: IRChain; resolved: CanonicalChain };

/** 规范化链式集合配置并保留原始作用域与连接定义 */
export const prepareChain = (source: IRChain): ChainStructure => ({ source, resolved: resolveChain(source) });

/** 计算链式集合的尺寸贡献或单元格排布与分支连线布局 */
export const layoutChain = (
  structure: ChainStructure,
  request: CompositeLayoutRequest,
  base: CompositeLayoutContext,
): CellAnswer => {
  const context: CellRun = { context: base, request, ordinal: 0 };

  const { source, resolved } = structure;
  const {
    items: _items,
    data: _data,
    skeleton: _skeleton,
    dataExpand: _expand,
    layout: _layout,
    defaultConnection: _connection,
    namespace: _namespace,
    type: _type,
    defaultCell,
    label,
    ...scope
  } = source;
  void _items;
  void _data;
  void _skeleton;
  void _expand;
  void _layout;
  void _connection;
  void _namespace;
  void _type;
  const down = resolved.direction === 'down';

  // 按深度优先出现顺序统一测量所有单元格，排布与连线生成在后续阶段完成
  const measureItems = (items: Array<CanonicalChainItem>): Array<MeasuredChainItem> =>
    items.map(item =>
      item.kind === 'cell'
        ? { kind: 'cell', measured: measureCell(item.cell, context, scope) }
        : { ...item, branches: item.branches.map(measureItems) },
    );
  const measured = measureItems(resolved.items);
  const block = layoutChainItems(measured, resolved.layout, resolved.connection, down);
  if (context.request.kind === 'contribution')
    return layoutCells(
      [],
      { width: down ? block.height : block.width, height: down ? block.width : block.height, scope },
      context,
    );

  // 布局完成后将主轴坐标映射回画布坐标，并为每个单元格生成共享同一分配边界的引用节点供连线寻址
  const targets = new Map(block.cells.map((cell, index) => [cell, { id: `cell-${index}` }]));
  const cells: Array<CellPlacement> = block.cells.map(cell => ({
    measured: cell.measured,
    x: down ? cell.y : cell.x,
    y: down ? cell.x : cell.y,
    width: down ? cell.height : cell.width,
    height: down ? cell.width : cell.height,
    role: 'chain-cell',
  }));
  const referenceNodes = cells.map((cell, index) => cellReferenceNode(`cell-${index}`, cell));
  const paths: Array<IRPath> = block.connections.map(({ from, to, options, autoFraction }) => {
    const route =
      options.route === 'auto' ? (autoFraction === undefined ? 'straight' : down ? '|-|' : '-|-') : options.route;
    const fraction = options.route === 'auto' ? autoFraction : options.fraction;
    const target = targets.get(to)!;
    const step: IRStep =
      route === 'straight'
        ? { type: 'step', kind: 'line', to: target }
        : route === '-|-' || route === '|-|'
          ? { type: 'step', kind: 'fold', via: route, ...(fraction === undefined ? {} : { fraction }), to: target }
          : { type: 'step', kind: 'fold', via: route, to: target };
    return { ...options.path, type: 'path', children: [{ type: 'step', kind: 'move', to: targets.get(from)! }, step] };
  });

  return layoutCells(
    cells,
    {
      width: down ? block.height : block.width,
      height: down ? block.width : block.height,
      scope,
      decoration: { style: defaultCell?.style, label },
      extra: [
        { type: 'scope', localNamespace: true, defaults: { reset: ['node'] }, children: [...referenceNodes, ...paths] },
      ],
    },
    context,
  );
};
