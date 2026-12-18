import type { IRTextBlock } from '@retikz/core';
import type { FC, ReactNode } from 'react';

import type { CollectedChartDeclaration, CollectedChartDeclarations } from '../_shared';
import { collectChartDeclarations, duplicateDeclarationError, splitPresentationMarkers } from '../_shared';

/** 具体 Chart chartType direct-child declarations 的共享收集结果 */
export type CollectedTypedChartDeclarations<TEncodings, TProperties, TMark> = CollectedChartDeclarations &
  Readonly<{
    /** 带来源路径的唯一字段映射声明 */
    encodings?: CollectedChartDeclaration<TEncodings>;
    /** 带来源路径的唯一常量属性声明 */
    properties?: CollectedChartDeclaration<TProperties>;
    /** 按作者顺序收集的 mark 输入 */
    marks?: Array<TMark>;
    /** 按固定语义槽位收集的标题、副标题、注释与来源文本 */
    presentation: Partial<Record<'title' | 'subtitle' | 'note' | 'source', IRTextBlock>>;
  }>;

type ChartDeclarationCollectionOptions<TEncodings, TProperties, TMarkProps, TMark> = Readonly<{
  encodingsComponent: FC<TEncodings>;
  encodingsName: string;
  propertiesComponent: FC<TProperties>;
  propertiesName: string;
  markComponent: FC<TMarkProps>;
  createMark: (props: TMarkProps) => TMark;
}>;

const EMPTY_TYPED_DECLARATIONS = Object.freeze({ presentation: Object.freeze({}) });

/** 收集具体图表组件下的公共子声明、展示文本标记与图表专属的 encodings / properties / mark 子声明；唯一声明重复或含未识别子元素时抛错 */
export const collectTypedChartDeclarations = <TEncodings, TProperties, TMarkProps, TMark>(
  children: ReactNode,
  options: ChartDeclarationCollectionOptions<TEncodings, TProperties, TMarkProps, TMark>,
): CollectedTypedChartDeclarations<TEncodings, TProperties, TMark> => {
  if (children === null || children === undefined || typeof children === 'boolean') {
    return EMPTY_TYPED_DECLARATIONS;
  }

  const presentationSplit = splitPresentationMarkers(children);
  let encodings: CollectedChartDeclaration<TEncodings> | undefined;
  let properties: CollectedChartDeclaration<TProperties> | undefined;
  const marks: Array<TMark> = [];
  const common = collectChartDeclarations(presentationSplit.chartChildren, (element, path) => {
    if (element.type === options.encodingsComponent) {
      if (encodings !== undefined) throw duplicateDeclarationError(options.encodingsName, path);
      encodings = { props: element.props as TEncodings, path };
      return true;
    }

    if (element.type === options.propertiesComponent) {
      if (properties !== undefined) throw duplicateDeclarationError(options.propertiesName, path);
      properties = { props: element.props as TProperties, path };
      return true;
    }

    if (element.type === options.markComponent) {
      marks.push(options.createMark(element.props as TMarkProps));
      return true;
    }

    return false;
  });

  return {
    ...common,
    ...(encodings === undefined ? {} : { encodings }),
    ...(properties === undefined ? {} : { properties }),
    ...(marks.length === 0 ? {} : { marks }),
    presentation: presentationSplit.presentation,
  };
};
