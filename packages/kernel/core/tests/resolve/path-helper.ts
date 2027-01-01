import { DEFAULT_CANONICAL_THEME, resolveArrowRegistry, resolvePatternRegistry } from '../../src';
import type { BoundPathResolution, PathCompileContext } from '../../src/compile/path';
import { bindPathTargets } from '../../src/compile/path';
import { resolvePath } from '../../src/resolve/path';
import type { PathResolveContext } from '../../src/resolve/path/types';
import type { IRPath } from '../../src/schemas';

type BuiltinProviderContext = Partial<Pick<PathCompileContext, 'scopeChain' | 'targetResolver'>> &
  Partial<PathResolveContext>;

const contextWithBuiltinProviders = (context: BuiltinProviderContext) => ({
  isInlineMathEnabled: false,
  arrowRegistry: resolveArrowRegistry(),
  patternRegistry: resolvePatternRegistry(),
  round: (value: number) => value,
  ...context,
  theme: context.theme ?? DEFAULT_CANONICAL_THEME,
});

/** resolve/path 测试统一注入内置 provider 的最小入口 */
export const resolvePathWithBuiltinProviders = (
  path: IRPath,
  context: BuiltinProviderContext = {},
): BoundPathResolution => bindPathTargets(resolvePath(path, contextWithBuiltinProviders(context)), context);
