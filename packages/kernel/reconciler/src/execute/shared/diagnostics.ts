import type { CompileOccurrenceLocator, CompileWarning } from '@retikz/core';
import { BuiltinCompileWarningCode, compareCompileOccurrences } from '@retikz/core';
import { formatPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import type { CompileNamespaceKey } from '../provenance';

/** 同一 namespace frame 内重复 id 的诊断载荷 */
export type DuplicateRegistration = {
  /** 同 frame 内重复出现的 id */
  id: string;
  /** 当前 frame 在栈中的深度（0 = 根 frame；每层 pushFrame 自增 1） */
  frameDepth: number;
  /** 当前 frame 的身份，用于隔离同深度的不同命名空间 */
  namespace: CompileNamespaceKey;
  /** 按注册顺序排列的全部声明位置，包含首次声明 */
  duplicateIrPaths: ReadonlyArray<PropertyPath>;
  /** 本次触发重名的最新声明位置；省略时回退读取 duplicateIrPaths 末项 */
  irPath?: PropertyPath;
};

/** 执行器内部来源标记，不进入公开绘图诊断契约 */
const compileWarningOccurrence = Symbol('compileWarningOccurrence');

/** 内部诊断分组身份，不进入枚举或 JSON 输出 */
const duplicateWarningContext = Symbol('duplicateWarningContext');

/** 内部已采纳诊断发布钩子，仅在最终提交发布阶段触发一次，不进入枚举或公开字段 */
const compileWarningPublishHook = Symbol('compileWarningPublishHook');

/** 保留分组与内部发布钩子的诊断记录 */
type DuplicateCompileWarning = CompileWarning & {
  [compileWarningOccurrence]?: CompileOccurrenceLocator;
  [duplicateWarningContext]?: Pick<DuplicateRegistration, 'namespace' | 'id'>;
  [compileWarningPublishHook]?: () => void;
};

/** 为内部 warning 绑定仅在最终采纳发布时触发一次的回调，不改变公开结构 */
export const attachCompileWarningPublishHook = (warning: CompileWarning, onPublish: (() => void) | undefined): void => {
  if (onPublish === undefined) return;
  Object.defineProperty(warning, compileWarningPublishHook, { value: onPublish });
};

/** 读取绑定在内部 warning 上的已采纳发布回调 */
export const compileWarningPublishHookOf = (warning: CompileWarning): (() => void) | undefined =>
  (warning as DuplicateCompileWarning)[compileWarningPublishHook];

/** 延迟格式化重复 id warning，避免同命名空间多次重名时对中间覆盖态重复拼接完整路径列表 */
export const createDuplicateWarning = (info: DuplicateRegistration, frameDepthOffset = 0): CompileWarning => {
  const path = info.irPath ?? info.duplicateIrPaths.at(-1)!;
  const effectiveDepth = info.frameDepth + frameDepthOffset;
  let cachedMessage: string | undefined;
  const formatMessage = (): string => {
    if (cachedMessage === undefined) {
      const frameNote =
        effectiveDepth === 0
          ? 'frame depth: 0 (root namespace)'
          : `frame depth: ${effectiveDepth} (under <Scope localNamespace>)`;
      const locations = info.duplicateIrPaths.map(item => formatPropertyPath(item));
      cachedMessage = `Duplicate id '${info.id}' registered in the same namespace frame (${frameNote}); defined at ${locations.join(', ')}. The later definition overrides the earlier one (last-wins).`;
    }
    return cachedMessage;
  };
  const warning = {
    code: BuiltinCompileWarningCode.DuplicateNodeId,
    path,
  } as CompileWarning;
  Object.defineProperty(warning, 'message', {
    enumerable: true,
    configurable: true,
    get: formatMessage,
  });
  Object.defineProperty(warning, duplicateWarningContext, { value: { namespace: info.namespace, id: info.id } });
  return warning;
};

/** 强制替换内部 warning occurrence，供 replay placement 重映射；保留延迟消息 getter，避免提前格式化中间重名诊断 */
export const replaceCompileWarningOccurrence = (
  warning: CompileWarning,
  occurrence: CompileOccurrenceLocator,
): CompileWarning => {
  const ordered = { code: warning.code, path: warning.path } as DuplicateCompileWarning;
  const messageDescriptor = Object.getOwnPropertyDescriptor(warning, 'message');
  if (messageDescriptor !== undefined) Object.defineProperty(ordered, 'message', messageDescriptor);
  else ordered.message = warning.message;
  const duplicate = (warning as DuplicateCompileWarning)[duplicateWarningContext];
  if (duplicate !== undefined) Object.defineProperty(ordered, duplicateWarningContext, { value: duplicate });
  const publishHook = (warning as DuplicateCompileWarning)[compileWarningPublishHook];
  if (publishHook !== undefined) Object.defineProperty(ordered, compileWarningPublishHook, { value: publishHook });
  Object.defineProperty(ordered, compileWarningOccurrence, { value: occurrence });
  return ordered;
};

/** 为内部 warning 绑定完整 occurrence，公开结构仍只保留 code/message/path */
export const withCompileWarningOccurrence = (
  warning: CompileWarning,
  occurrence: CompileOccurrenceLocator | undefined,
): CompileWarning => {
  if (occurrence === undefined || compileWarningOccurrence in warning) return warning;
  return replaceCompileWarningOccurrence(warning, occurrence);
};

/** 读取 warning 的完整 occurrence；root/global warning 回退到公开 locator */
export const compileWarningOccurrenceOf = (warning: CompileWarning): CompileOccurrenceLocator =>
  (warning as DuplicateCompileWarning)[compileWarningOccurrence] ?? {
    sourcePath: warning.path,
    expansionPath: [],
  };

/** 同一命名空间和 id 只保留最终声明快照，再按来源稳定排序并一次性物化公开消息 */
export const orderCompileWarnings = (warnings: ReadonlyArray<CompileWarning>): Array<CompileWarning> => {
  // 最后一次重名报告的输入序号，保留与其它诊断的相对顺序
  const grouped = new Map<CompileNamespaceKey, Map<string, number>>();
  warnings.forEach((warning, index) => {
    const duplicate = (warning as DuplicateCompileWarning)[duplicateWarningContext];
    if (duplicate === undefined) return;
    let names = grouped.get(duplicate.namespace);
    if (names === undefined) {
      names = new Map();
      grouped.set(duplicate.namespace, names);
    }
    names.set(duplicate.id, index);
  });
  return warnings
    .filter((warning, index) => {
      const duplicate = (warning as DuplicateCompileWarning)[duplicateWarningContext];
      return duplicate === undefined || grouped.get(duplicate.namespace)?.get(duplicate.id) === index;
    })
    .map(warning => {
      const materialized: DuplicateCompileWarning = {
        code: warning.code,
        message: warning.message,
        path: warning.path,
      };
      const duplicate = (warning as DuplicateCompileWarning)[duplicateWarningContext];
      if (duplicate !== undefined) Object.defineProperty(materialized, duplicateWarningContext, { value: duplicate });
      const publishHook = (warning as DuplicateCompileWarning)[compileWarningPublishHook];
      if (publishHook !== undefined)
        Object.defineProperty(materialized, compileWarningPublishHook, { value: publishHook });
      Object.defineProperty(materialized, compileWarningOccurrence, { value: compileWarningOccurrenceOf(warning) });
      return Object.freeze(materialized);
    })
    .sort((left, right) =>
      compareCompileOccurrences(compileWarningOccurrenceOf(left), compileWarningOccurrenceOf(right)),
    );
};

/** 把结构化编译 warning 格式化为统一的可读消息 */
export const formatCompileWarning = (warning: CompileWarning): string =>
  `[retikz] ${warning.code} at ${formatPropertyPath(warning.path)}: ${warning.message}`;

// 未声明 key 的普通源树无需建立身份集合；输出树在分页时核对同一规则
export const visitDuplicateSiblingKeys = <T>(
  children: ReadonlyArray<T>,
  keyOf: (child: T) => string | undefined,
  report: (key: string, index: number) => void,
) => {
  if (!children.some(child => keyOf(child) !== undefined)) return;
  const seen = new Set<string>();
  for (const [index, child] of children.entries()) {
    const key = keyOf(child) ?? String(index);
    if (seen.has(key)) report(key, index);
    seen.add(key);
  }
};
