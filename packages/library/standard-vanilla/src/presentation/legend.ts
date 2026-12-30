import type { IRChild, CompositeInputBinding } from '@retikz/core';
import { RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard';
import type { IRLegendItem, IRLegendTick, InputLegendConfig } from '@retikz/standard/presentation';
import { createLegend, legendProviderContribution } from '@retikz/standard/presentation';
import { embed } from '@retikz/vanilla';
import type { InputChild, InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { STANDARD_LEGEND_EMBED_KIND } from '../constants';

type InputLegendItemsContent = Omit<Extract<InputLegendConfig['content'], { kind: 'items' }>, 'items'> & {
  /** 按声明顺序排列的离散图例项列表，每项的样本支持任意 Vanilla 子内容，可选标签支持纯文本或 Vanilla 子内容 */
  items: Array<
    Omit<IRLegendItem, 'sample' | 'label'> & {
      /** 用于直观展示该条目样式的 Vanilla 子内容 */
      sample: InputChild;
      /** 紧随样本显示的可选纯文本或 Vanilla 说明标签子内容 */
      label?: string | InputChild;
    }
  >;
};

type InputLegendRampContent = Omit<Extract<InputLegendConfig['content'], { kind: 'ramp' }>, 'sample' | 'ticks'> & {
  /** 呈现连续渐变或标尺样式的 Vanilla 视觉样本子内容 */
  sample: InputChild;
  /** 沿色带主轴排列的归一化刻度列表，各刻度可选标签支持纯文本或 Vanilla 子内容 */
  ticks: Array<
    Omit<IRLegendTick, 'label'> & {
      /** 标注该刻度含义的可选纯文本或 Vanilla 说明标签子内容 */
      label?: string | InputChild;
    }
  >;
};

/**
 * 在 Vanilla 场景中创建图例的输入配置
 * @description 允许在标题、离散图例项的样本与标签、以及连续色带的样本与刻度标签等插槽中直接传入任意 Vanilla 子内容（标题与标签亦支持纯文本简写），由场景归一化阶段统一展开为可序列化的子节点
 */
export type LegendOptions = Omit<InputLegendConfig, 'title' | 'content'> & {
  /** 可选的图例标题，接受纯文本或任意可归一化为单个子节点的绘制内容 */
  title?: string | InputChild;
  /** 图例主体内容，按 `kind` 互斥选择离散图例项列表（`'items'`）或连续色带（`'ramp'`） */
  content: InputLegendItemsContent | InputLegendRampContent;
};

/** 待批量归一化的图例插槽元信息 */
type PendingLegendSlot = Readonly<{
  /** 插槽在最终图例 IR 节点中的属性路径，仅存在运行时输入绑定时读取 */
  createPath: () => ReadonlyArray<string | number>;
  /** 仅在错误路径上惰性拼装的可读插槽名称 */
  createLabel: () => string;
}>;

const STATIC_LEGEND_PROVIDER_DEPENDENCIES = legendProviderContribution;

/**
 * 图例在 Vanilla 场景中的嵌入适配器
 * @description 在 `normalizeScene` 阶段批量归一化标题与主体各内容插槽（离散项的样本与标签，或连续色带的样本与刻度标签），构造图例复合节点并汇总图例及各插槽的编译依赖提供器、路径重映射后的运行时输入绑定与作者定位信息。若未通过 `normalizeScene` 提供 `normalizeChildren`，或任一插槽未能归一化为恰好一个子节点，下沉时会抛出 `RetikzStandardError`
 */
export const legendInputEmbedAdapter: InputEmbedAdapter<LegendOptions> = {
  kind: STANDARD_LEGEND_EMBED_KIND,
  lower: (props, context) => {
    const { title: sourceTitle, content: sourceContent, ...sourceProps } = props;
    const slotInputs: Array<InputChild> = [];
    const slotMeta: Array<PendingLegendSlot> = [];

    const registerSlot = (
      child: InputChild,
      createLabel: () => string,
      createPath: () => ReadonlyArray<string | number>,
    ): number => {
      const slotIndex = slotInputs.length;
      slotInputs.push(child);
      slotMeta.push({ createLabel, createPath });
      return slotIndex;
    };

    const titleSlot =
      sourceTitle === undefined || typeof sourceTitle === 'string'
        ? -1
        : registerSlot(
            sourceTitle,
            () => 'Standard Legend title',
            () => ['title'],
          );

    const itemSlots =
      sourceContent.kind === 'items'
        ? sourceContent.items.map((item, index) => ({
            sampleSlot: registerSlot(
              item.sample,
              () =>
                item.key === undefined
                  ? `Standard Legend item #${index} sample`
                  : `Standard Legend item '${item.key}' sample`,
              () => ['content', 'items', index, 'sample'],
            ),
            labelSlot:
              item.label === undefined || typeof item.label === 'string'
                ? -1
                : registerSlot(
                    item.label,
                    () =>
                      item.key === undefined
                        ? `Standard Legend item #${index} label`
                        : `Standard Legend item '${item.key}' label`,
                    () => ['content', 'items', index, 'label'],
                  ),
          }))
        : undefined;

    const rampSampleSlot =
      sourceContent.kind === 'ramp'
        ? registerSlot(
            sourceContent.sample,
            () => 'Standard Legend ramp sample',
            () => ['content', 'sample'],
          )
        : -1;
    const rampTickSlots =
      sourceContent.kind === 'ramp'
        ? sourceContent.ticks.map((tick, index) =>
            tick.label === undefined || typeof tick.label === 'string'
              ? -1
              : registerSlot(
                  tick.label,
                  () =>
                    tick.key === undefined
                      ? `Standard Legend tick #${index} label`
                      : `Standard Legend tick '${tick.key}' label`,
                  () => ['content', 'ticks', index, 'label'],
                ),
          )
        : undefined;

    if (slotInputs.length === 0) {
      return {
        node: createLegend({
          ...sourceProps,
          ...(typeof sourceTitle === 'string' ? { title: sourceTitle } : {}),
          content: sourceContent as InputLegendConfig['content'],
        }),
        providerDependencies: STATIC_LEGEND_PROVIDER_DEPENDENCIES,
      };
    }

    const normalizeChildren = context.normalizeChildren;
    if (normalizeChildren === undefined) {
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.AuthoringInvalid,
        message: 'Standard Legend inputs require Kernel Vanilla normalizeScene.',
        details: { operation: 'legendInputEmbedAdapter' },
      });
    }

    const normalized = normalizeChildren(slotInputs);
    if (normalized.children.length !== slotInputs.length) {
      if (slotInputs.length === 1) {
        const label = slotMeta[0].createLabel();
        throw new RetikzStandardError({
          code: RetikzStandardErrorCode.AuthoringInvalid,
          message: `${label} must normalize to exactly one IRChild.`,
          details: { childCount: normalized.children.length, label },
        });
      }
      for (let index = 0; index < slotInputs.length; index++) {
        const single = normalizeChildren([slotInputs[index]]);
        if (single.children.length !== 1) {
          const label = slotMeta[index].createLabel();
          throw new RetikzStandardError({
            code: RetikzStandardErrorCode.AuthoringInvalid,
            message: `${label} must normalize to exactly one IRChild.`,
            details: { childCount: single.children.length, label },
          });
        }
      }
      const label = slotMeta[0].createLabel();
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.AuthoringInvalid,
        message: `${label} must normalize to exactly one IRChild.`,
        details: { childCount: normalized.children.length, label },
      });
    }

    const normalizedChildren: ReadonlyArray<IRChild> = normalized.children;
    const title =
      typeof sourceTitle === 'string' ? sourceTitle : titleSlot === -1 ? undefined : normalizedChildren[titleSlot];
    const content =
      sourceContent.kind === 'items'
        ? {
            ...sourceContent,
            items: sourceContent.items.map(({ sample: _sample, label, ...item }, index) => {
              void _sample;
              const slots = itemSlots![index];
              const resolvedLabel =
                typeof label === 'string'
                  ? label
                  : slots.labelSlot === -1
                    ? undefined
                    : normalizedChildren[slots.labelSlot];
              return {
                ...item,
                sample: normalizedChildren[slots.sampleSlot],
                ...(resolvedLabel === undefined ? {} : { label: resolvedLabel }),
              };
            }),
          }
        : {
            ...sourceContent,
            sample: normalizedChildren[rampSampleSlot],
            ticks: sourceContent.ticks.map(({ label, ...tick }, index) => {
              const slotIndex = rampTickSlots![index];
              const resolvedLabel =
                typeof label === 'string' ? label : slotIndex === -1 ? undefined : normalizedChildren[slotIndex];
              return {
                ...tick,
                ...(resolvedLabel === undefined ? {} : { label: resolvedLabel }),
              };
            }),
          };

    const runtimeInputs: Array<CompositeInputBinding> | undefined = normalized.runtimeInputs?.length
      ? normalized.runtimeInputs.map(binding => ({
          input: binding.input,
          path: [...slotMeta[Number(binding.path[0])].createPath(), ...binding.path.slice(1)],
        }))
      : undefined;

    const childRoots = normalized.providerDependencies.roots;
    const childProviders = normalized.providerDependencies.providers;

    return {
      node: createLegend({
        ...sourceProps,
        ...(title === undefined ? {} : { title }),
        content,
      }),
      providerDependencies:
        childRoots.length === 0 && childProviders.length === 0
          ? STATIC_LEGEND_PROVIDER_DEPENDENCIES
          : {
              roots: [...legendProviderContribution.roots, ...childRoots],
              providers: [...legendProviderContribution.providers, ...childProviders],
            },
      ...(runtimeInputs === undefined ? {} : { runtimeInputs }),
      ...(normalized.authoringSites.length === 0 ? {} : { authoringSites: normalized.authoringSites }),
    };
  },
};

/**
 * 创建可嵌入 Vanilla 场景的图例图元
 * @description 返回的嵌入对象在场景归一化阶段通过 `legendInputEmbedAdapter` 下沉为图例复合节点；若 `options.id` 已指定，会同步作为该嵌入对象的标识
 * @param options 图例的布局、标题、离散项或连续色带内容及样式配置
 * @returns 可直接作为 Vanilla 场景子节点的图例嵌入对象
 */
export const legend = (options: LegendOptions): InputEmbed<LegendOptions> =>
  embed({
    adapter: legendInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
