import type { IRChild, CompositeInputBinding } from '@retikz/core';
import { trackLayoutProvider } from '@retikz/layout';
import type { IRLegendItem, IRLegendTick, InputLegendConfig } from '@retikz/standard/presentation';
import {
  RetikzStandardError,
  RetikzStandardErrorCode,
  createLegend,
  legendProvider,
} from '@retikz/standard/presentation';
import { embed } from '@retikz/vanilla';
import type { InputChild, InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

import { STANDARD_LEGEND_EMBED_KIND } from '../constants';

type InputLegendChild = InputChild;

type InputLegendItemsContent = Omit<Extract<InputLegendConfig['content'], { kind: 'items' }>, 'items'> & {
  items: Array<
    Omit<IRLegendItem, 'sample' | 'label'> & {
      sample: InputLegendChild;
      label?: InputLegendChild;
    }
  >;
};

type InputLegendRampContent = Omit<Extract<InputLegendConfig['content'], { kind: 'ramp' }>, 'sample' | 'ticks'> & {
  sample: InputLegendChild;
  ticks: Array<
    Omit<IRLegendTick, 'label'> & {
      label?: InputLegendChild;
    }
  >;
};

/**
 * 在 Vanilla 场景中创建图例的输入配置
 * @description 允许在标题、离散图例项的样本与标签、以及连续色带的样本与刻度标签等插槽中直接传入任意 Vanilla 子内容，由场景归一化阶段统一展开为可序列化的子节点
 */
export type InputLegend = Omit<InputLegendConfig, 'title' | 'content'> & {
  /** 可选的图例标题，接受任意可归一化为单个子节点的文本或绘制内容 */
  title?: InputLegendChild;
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

const STATIC_LEGEND_PROVIDER_DEPENDENCIES = {
  roots: [legendProvider.key],
  providers: [legendProvider, trackLayoutProvider],
};

/**
 * 图例在 Vanilla 场景中的嵌入适配器
 * @description 在 `normalizeScene` 阶段批量归一化标题与主体各内容插槽（离散项的样本与标签，或连续色带的样本与刻度标签），构造图例复合节点并汇总图例及各插槽的编译依赖提供器、路径重映射后的运行时输入绑定与作者定位信息。若未通过 `normalizeScene` 提供 `normalizeChildren`，或任一插槽未能归一化为恰好一个子节点，下沉时会抛出 `RetikzStandardError`
 */
export const legendInputEmbedAdapter: InputEmbedAdapter<InputLegend> = {
  kind: STANDARD_LEGEND_EMBED_KIND,
  lower: (props, context) => {
    const { title: sourceTitle, content: sourceContent, ...sourceProps } = props;
    const slotInputs: Array<InputLegendChild> = [];
    const slotMeta: Array<PendingLegendSlot> = [];

    const registerSlot = (
      child: InputLegendChild,
      createLabel: () => string,
      createPath: () => ReadonlyArray<string | number>,
    ): number => {
      const slotIndex = slotInputs.length;
      slotInputs.push(child);
      slotMeta.push({ createLabel, createPath });
      return slotIndex;
    };

    const titleSlot =
      sourceTitle === undefined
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
              () => `Standard Legend item '${item.key}' sample`,
              () => ['content', 'items', index, 'sample'],
            ),
            labelSlot:
              item.label === undefined
                ? -1
                : registerSlot(
                    item.label,
                    () => `Standard Legend item '${item.key}' label`,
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
            tick.label === undefined
              ? -1
              : registerSlot(
                  tick.label,
                  () => `Standard Legend tick '${tick.key}' label`,
                  () => ['content', 'ticks', index, 'label'],
                ),
          )
        : undefined;

    if (slotInputs.length === 0) {
      return {
        node: createLegend({
          ...sourceProps,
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
    const title = titleSlot === -1 ? undefined : normalizedChildren[titleSlot];
    const content =
      sourceContent.kind === 'items'
        ? {
            ...sourceContent,
            items: sourceContent.items.map(({ sample: _sample, label: _label, ...item }, index) => {
              void _sample;
              void _label;
              const slots = itemSlots![index];
              return {
                ...item,
                sample: normalizedChildren[slots.sampleSlot],
                ...(slots.labelSlot === -1 ? {} : { label: normalizedChildren[slots.labelSlot] }),
              };
            }),
          }
        : {
            ...sourceContent,
            sample: normalizedChildren[rampSampleSlot],
            ticks: sourceContent.ticks.map(({ label: _label, ...tick }, index) => {
              void _label;
              const slotIndex = rampTickSlots![index];
              return {
                ...tick,
                ...(slotIndex === -1 ? {} : { label: normalizedChildren[slotIndex] }),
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
              roots: [legendProvider.key, ...childRoots],
              providers: [legendProvider, trackLayoutProvider, ...childProviders],
            },
      ...(runtimeInputs === undefined ? {} : { runtimeInputs }),
      ...(normalized.authoringSites.length === 0 ? {} : { authoringSites: normalized.authoringSites }),
    };
  },
};

/**
 * 创建可嵌入 Vanilla 场景的图例图元
 * @description 返回的嵌入对象在场景归一化阶段通过 `legendInputEmbedAdapter` 下沉为图例复合节点；若 `input.id` 已指定，会同步作为该嵌入对象的标识
 * @param input 图例的布局、标题、离散项或连续色带内容及样式配置
 * @returns 可直接作为 Vanilla 场景子节点的图例嵌入对象
 */
export const legend = (input: InputLegend): InputEmbed<InputLegend> =>
  embed({
    adapter: legendInputEmbedAdapter,
    ...(input.id === undefined ? {} : { id: input.id }),
    props: input,
  });
