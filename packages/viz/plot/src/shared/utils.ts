import type { IRChild, IRNode, IRPathBase, IRScope } from '@retikz/core';

/** 数据空间中的图元默认参与位置域推断 */
export const DEFAULT_CONTRIBUTE_TO_DOMAIN = true;

/** 默认整图宽度（user units），用于 lowering 与 locator 缺省尺寸 */
export const DEFAULT_PLOT_WIDTH = 480;

/** 默认整图高度（user units），用于 lowering 与 locator 缺省尺寸 */
export const DEFAULT_PLOT_HEIGHT = 300;

/** label 字号（测量与实绘共用），无显式 fontSize 时的默认值 */
export const DEFAULT_FONT_SIZE = 11;

/** 默认刻度线长（user units）；axis 与 guide 复用 */
export const DEFAULT_AXIS_TICK_LENGTH = 6;

/** 默认刻度线到 label 的间距（user units）；axis 与 guide 共用 */
export const DEFAULT_AXIS_LABEL_GAP = 4;

/** 区分具有子树的 Core Scope 和同名扩展 */
export const isIRScope = (child: IRChild): child is IRScope => child.type === 'scope' && 'children' in child;

/** 区分具有位置的 Core Node 和同名扩展 */
export const isIRNode = (child: IRChild): child is IRNode => child.type === 'node' && 'position' in child;

/** 区分具有步骤序列的 Core Path 和同名扩展 */
export const isIRPath = (child: IRChild): child is IRPathBase => child.type === 'path' && 'children' in child;
