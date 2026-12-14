import type { LayoutProps, ReactInputEmbedContext } from '@retikz/react';
import type { CompileOptions } from '@retikz/reconciler';
import type { AnyInputEmbedAdapter } from '@retikz/vanilla';
import type { FC, ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

/** Diagram 独立渲染模式接管的 Layout 属性，包含宿主 style */
export const diagramLayoutHostPropKeys = [
  'authoring',
  'handlers',
  'reconciler',
  'onDiagnostic',
  'width',
  'height',
  'viewBox',
  'className',
  'style',
  'renderer',
  'animate',
  'snapshotAt',
  'animationRef',
  'idPrefix',
  'nodeDistance',
  'fontSize',
  'shapes',
  'boundaries',
  'clips',
  'arrows',
  'patterns',
  'paths',
  'composites',
  'themeDefinitions',
  'lowerTex',
  'onArtifacts',
  'onCompileResult',
] as const;

/** 两个图入口都必须实现的宿主嵌入静态协议 */
export type DiagramEmbeddableComponent<TProps> = FC<TProps> & {
  isTier2Embeddable: true;
  inputEmbedAdapter: AnyInputEmbedAdapter;
  createInputEmbedProps: (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => unknown;
};

/** 两种独立渲染入口共用的宿主属性 */
export type DiagramLayoutHostProps = Pick<LayoutProps & CompileOptions, (typeof diagramLayoutHostPropKeys)[number]>;

/** 保留显式 undefined，嵌入模式同样按自有键识别宿主属性 */
export const diagramLayoutHostPropsOf = (props: DiagramLayoutHostProps): DiagramLayoutHostProps => {
  const output: DiagramLayoutHostProps = {};
  for (const key of diagramLayoutHostPropKeys) {
    if (Object.hasOwn(props, key)) Object.assign(output, { [key]: props[key] });
  }
  return output;
};

/** 按声明顺序展开 Fragment，非空叶子交由具体图类型校验 */
export const visitDiagramChildren = (children: ReactNode, visit: (child: ReactNode) => void): void => {
  Children.forEach(children, child => {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      visitDiagramChildren(child.props.children, visit);
      return;
    }
    visit(child);
  });
};
