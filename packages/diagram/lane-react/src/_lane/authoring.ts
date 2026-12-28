import type { LayoutProps } from '@retikz/react';
import type { CompileOptions } from '@retikz/reconciler';
import type { ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

/** Lane 独立渲染模式接管的 Layout 属性，包含宿主 style */
export const laneLayoutHostPropKeys = [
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
  'theme',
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

/** 独立渲染入口共用的宿主属性 */
export type LaneLayoutHostProps = Pick<LayoutProps & CompileOptions, (typeof laneLayoutHostPropKeys)[number]>;

/** 按声明顺序展开 Fragment，非空叶子交由具体图类型校验 */
export const visitLaneChildren = (children: ReactNode, visit: (child: ReactNode) => void): void => {
  Children.forEach(children, child => {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      visitLaneChildren(child.props.children, visit);
      return;
    }
    visit(child);
  });
};
