import type { IRClassValue, IRPathLabel } from '@retikz/core';
import { mergeDefinedProperties, pickDefined } from '@retikz/foundation';
import type { InputPath, InputStep, PathOptions } from '@retikz/vanilla';
import type { FC, ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

import { RetikzReactError, RetikzReactErrorCode } from '../../error';
import type { HydrationEventProps, ReactItemKeyProps } from '../../shared';
import { KernelDisplayName, expandNestedComponent, getDisplayName, mergeLabels } from '../../shared';
import type { PathLabelProps } from './PathLabel';
import { convertStepProps } from './Step';
import type { StepProps } from './Step';

/** 用子步骤声明路径，并设置样式、箭头与交互 */
export type PathProps = Omit<PathOptions, 'way' | 'children' | 'key' | 'class'> &
  ReactItemKeyProps &
  HydrationEventProps & {
    /** 路径的 Retikz 类名。多类用数组按顺序叠加，不写入 DOM */
    className?: IRClassValue;
    /** 路径步骤与标签 */
    children: Exclude<ReactNode, undefined>;
  };

/**
 * 绘图路径
 * @description 通过子步骤描述路径
 */
export const Path: FC<PathProps> = () => null;
Path.displayName = KernelDisplayName.Path;

/** 收集 <Path> children 中的 <Step> Input */
export const readPathChildren = (children: ReactNode) => {
  const labels: Array<IRPathLabel> = [];
  const steps: Array<InputStep> = [];

  const visit = (node: ReactNode): void => {
    Children.forEach(node, child => {
      if (!isValidElement(child)) return;
      if (child.type === Fragment) {
        visit((child.props as { children?: ReactNode }).children);
        return;
      }

      if (getDisplayName(child) === KernelDisplayName.PathLabel) {
        const { children: text, ...options } = child.props as PathLabelProps;
        labels.push({ ...mergeDefinedProperties([options]), text });
        return;
      }
      if (getDisplayName(child) === KernelDisplayName.Step) {
        steps.push(convertStepProps(child.props as StepProps, steps.length === 0));
        return;
      }

      const expanded = expandNestedComponent(child, '<Path>');
      if (expanded !== undefined) visit(expanded);
    });
  };

  visit(children);

  return { steps, labels };
};

/** 把 <Path> props 组装为 Vanilla InputPath */
export const convertPathProps = (props: PathProps): InputPath => {
  const { steps, labels } = readPathChildren(props.children);
  const label = mergeLabels(props.label, labels);
  const path = {
    ...(label === undefined ? {} : { label }),
    ...(props.itemKey === undefined ? {} : { key: props.itemKey }),
    ...(props.className === undefined ? {} : { class: props.className }),
    type: 'path' as const,
    ...pickDefined(props, [
      'paintOnly',
      'pointerEvents',
      'id',
      'meta',
      'animations',
      'cornerRadius',
      'zIndex',
      'rotate',
      'scale',
      'marks',
      'style',
      'arrow',
      'authoring',
    ]),
  };
  if (steps.length === 0) throw new RetikzReactError(RetikzReactErrorCode.Kernel, 'Path 必须指定 Step 子元素');
  return { ...path, children: steps };
};
