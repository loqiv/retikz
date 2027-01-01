import type { PathResolution } from '../../resolve';
import { emitPath } from './emit';
import { layoutPath } from './layout';
import type { CompiledPath, PathCompileContext, PreparedPathCompilation } from './types';

/** 编排当前路径的布局和绘制，消费调用方确认有效的阶段产物 */
export const compilePath = (
  resolution: PathResolution,
  context: PathCompileContext,
  prepared?: PreparedPathCompilation,
): CompiledPath => {
  const { targetMap, layout } = layoutPath(resolution, context, prepared);
  const emit = emitPath(resolution, layout, context, prepared?.emit);
  return { targetMap, layout, emit, style: { shadow: resolution.canonicalPath.shadow } };
};
