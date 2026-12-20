import type {
  AnyCoreDependencyProvider,
  CompositeInputBinding,
  CoreProviderContribution,
  CoreProviderKey,
  IRChild,
} from '@retikz/core';
import { RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard';
import type { IRArray, IRCell } from '@retikz/standard/collection';
import { arrayProviderContribution, mapProviderContribution } from '@retikz/standard/collection';
import type { InputChild, InputEmbedAuthoringSite, InputEmbedContext } from '@retikz/vanilla';

/**
 * 集合单元格的 Vanilla 输入类型，将单元格 `content` 扩展为支持纯文本或任意 Vanilla 绘制节点
 * @description 纯文本会直接保留到 Standard IR 中；Vanilla 绘制节点会在场景归一化阶段转换为 Core IR
 * @template TCell 基础单元格类型，除 `content` 外的其余字段保持不变，默认使用 `IRCell`
 */
export type InputCell<
  TCell extends {
    /** 单元格显示的纯文本或单个 Core IR 绘制节点 */
    content?: string | IRChild;
  } = IRCell,
> = Omit<TCell, 'content'> & {
  /** 单元格显示的纯文本或单个 Vanilla 绘制节点 */
  content?: string | InputChild;
};

/** 按当前集合 provider 贡献与 `dataExpand` 策略（省略默认 `true`）装配去重后的最小数据展开 provider 依赖集合 */
export const resolveDataCellDependencies = (
  contribution: CoreProviderContribution,
  dataExpand: IRArray['dataExpand'],
) => {
  const expandArray =
    dataExpand === undefined || dataExpand === true || (Array.isArray(dataExpand) && dataExpand.includes('array'));
  const expandMap =
    dataExpand === undefined || dataExpand === true || (Array.isArray(dataExpand) && dataExpand.includes('map'));
  const roots: Array<CoreProviderKey> = [...contribution.roots];
  const providers: Array<AnyCoreDependencyProvider> = [...contribution.providers];
  const appendContribution = (extra: CoreProviderContribution) => {
    roots.push(...extra.roots);
    for (const provider of extra.providers) {
      if (!providers.includes(provider)) providers.push(provider);
    }
  };
  if (expandArray && contribution !== arrayProviderContribution) appendContribution(arrayProviderContribution);
  if (expandMap && contribution !== mapProviderContribution) appendContribution(mapProviderContribution);
  return { roots, providers };
};

/** 待批量归一化的单个绘图单元格记录 */
type PendingDrawingCell = {
  /** 待回填 `content` 字段的浅拷贝单元格对象 */
  target: { content?: string | IRChild };
  /** 单元格在集合节点中的属性路径（不含尾部 `'content'`） */
  path: ReadonlyArray<string | number>;
};

/** 创建集合单元格归一化收集器（纯文本/空单元格零拷贝透传，嵌入绘图节点在 `flush()` 中批量归一化并重映射路径）；缺少 `context.normalizeChildren` 或单元格归一化结果不为恰好一个子节点时抛出 `AuthoringInvalid` 错误 */
export const createCellCollector = (context: InputEmbedContext, contribution: CoreProviderContribution) => {
  const normalizeChildren = context.normalizeChildren;
  if (!normalizeChildren)
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: 'Collection cells require Kernel Vanilla normalizeScene.',
      details: { operation: 'normalizeCells' },
    });

  const roots: Array<CoreProviderKey> = [...contribution.roots];
  const providers: Array<AnyCoreDependencyProvider> = [...contribution.providers];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<CompositeInputBinding> = [];
  const drawingInputs: Array<InputChild> = [];
  const pendingDrawings: Array<PendingDrawingCell> = [];

  const normalizeObject = <TCell extends { content?: string | InputChild }>(
    cell: TCell,
    createPath: () => ReadonlyArray<string | number>,
  ): Omit<TCell, 'content'> & { content?: string | IRChild } => {
    const content = cell.content;
    if (content === undefined) {
      if (!('content' in cell)) return cell as Omit<TCell, 'content'>;
      const { content: _omitted, ...props } = cell;
      void _omitted;
      return props;
    }
    if (typeof content === 'string') return cell as Omit<TCell, 'content'> & { content: string };

    const target = { ...cell, content: undefined } as Omit<TCell, 'content'> & { content?: string | IRChild };
    drawingInputs.push(content);
    pendingDrawings.push({ target, path: createPath() });
    return target;
  };

  const normalize = <TCell extends { content?: string | InputChild }>(
    cell: string | TCell,
    createPath: () => ReadonlyArray<string | number>,
  ) => (typeof cell === 'string' ? cell : normalizeObject(cell, createPath));

  const flush = () => {
    if (drawingInputs.length === 0) return;

    const normalized = normalizeChildren(drawingInputs);
    if (normalized.children.length !== drawingInputs.length) {
      if (drawingInputs.length === 1) {
        throw new RetikzStandardError({
          code: RetikzStandardErrorCode.AuthoringInvalid,
          message: 'Each cell must contain exactly one drawable child.',
          details: { path: [...pendingDrawings[0].path], childCount: normalized.children.length },
        });
      }
      for (let index = 0; index < drawingInputs.length; index++) {
        const single = normalizeChildren([drawingInputs[index]]);
        if (single.children.length !== 1) {
          throw new RetikzStandardError({
            code: RetikzStandardErrorCode.AuthoringInvalid,
            message: 'Each cell must contain exactly one drawable child.',
            details: { path: [...pendingDrawings[index].path], childCount: single.children.length },
          });
        }
      }
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.AuthoringInvalid,
        message: 'Each cell must contain exactly one drawable child.',
        details: { path: [...pendingDrawings[0].path], childCount: normalized.children.length },
      });
    }

    for (let index = 0; index < pendingDrawings.length; index++) {
      pendingDrawings[index].target.content = normalized.children[index];
    }
    roots.push(...normalized.providerDependencies.roots);
    providers.push(...normalized.providerDependencies.providers);
    authoringSites.push(...normalized.authoringSites);
    for (const binding of normalized.runtimeInputs ?? []) {
      const slot = pendingDrawings[Number(binding.path[0])];
      runtimeInputs.push({ input: binding.input, path: [...slot.path, 'content', ...binding.path.slice(1)] });
    }
  };

  return {
    normalize,
    normalizeObject,
    flush,
    providerDependencies: { roots, providers },
    authoringSites,
    runtimeInputs,
  };
};
