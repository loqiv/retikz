import type { ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

/** 递归展开 React `Fragment` 并跳过 `null`、`undefined` 与布尔占位节点，按声明顺序回调直属子节点 */
export const visitReactChildren = (children: ReactNode, visit: (child: ReactNode) => void): void => {
  Children.forEach(children, child => {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      visitReactChildren(child.props.children, visit);
      return;
    }

    visit(child);
  });
};
