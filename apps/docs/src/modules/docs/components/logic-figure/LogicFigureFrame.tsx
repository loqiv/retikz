import type { IRFont, IRNodeStyle, IRTextBlock } from '@retikz/core';
import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import type { ScopeProps } from '@retikz/react';
import { Node, Scope } from '@retikz/react';
import type { SurfaceProps } from '@retikz/standard-react/presentation';
import { Surface } from '@retikz/standard-react/presentation';
import type { FC, ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

type LogicFigureFrameCaptionText = Readonly<{
  text: IRTextBlock;
  textColor?: IRNodeStyle['textColor'];
  opacity?: number;
  font?: IRFont;
}>;

/** 文档逻辑图分组框接受的 Scope 与 Surface 属性 */
export type LogicFigureFrameProps = Omit<ScopeProps, 'children'> &
  Pick<SurfaceProps, 'background' | 'border' | 'cornerRadius' | 'padding' | 'overflow'> &
  Readonly<{
    /** 分组内的任意 Core 或 Standard 图元 */
    children?: ReactNode;
  }>;

/** 文档逻辑图分组标题属性 */
export type LogicFigureFrameTitleProps = Omit<LogicFigureFrameCaptionText, 'text'> &
  Readonly<{
    /** 分组标题文本 */
    children: IRTextBlock;
  }>;

/** 文档逻辑图分组说明属性 */
export type LogicFigureFrameDescriptionProps = Omit<LogicFigureFrameCaptionText, 'text'> &
  Readonly<{
    /** 分组说明文本 */
    children: IRTextBlock;
  }>;

type LogicFigureFrameParts = Readonly<{
  body: Array<ReactNode>;
  title?: LogicFigureFrameTitleProps;
  description?: LogicFigureFrameDescriptionProps;
}>;

const logicFigureFrameDefaults = {
  background: { fill: 'lightgray' as const, opacity: { fill: 0.04 } },
  border: { stroke: 'lightgray' as const, dashPattern: [4, 3] as [number, number] },
  cornerRadius: 4,
  padding: 10,
};

/** 从透明 Fragment 与直接 children 收集分组标题、说明及 body */
const readLogicFigureFrameParts = (children: ReactNode): LogicFigureFrameParts => {
  const result: {
    body: Array<ReactNode>;
    title?: LogicFigureFrameTitleProps;
    description?: LogicFigureFrameDescriptionProps;
  } = {
    body: [],
  };

  const visit = (nodes: ReactNode): void => {
    Children.forEach(nodes, child => {
      if (isValidElement(child) && child.type === Fragment) {
        visit((child.props as { children?: ReactNode }).children);
        return;
      }

      if (isValidElement<LogicFigureFrameTitleProps>(child) && child.type === LogicFigureFrameTitle) {
        if (result.title !== undefined) throw new Error('LogicFigureFrame accepts at most one LogicFigureFrameTitle.');
        result.title = child.props;
        return;
      }

      if (isValidElement<LogicFigureFrameDescriptionProps>(child) && child.type === LogicFigureFrameDescription) {
        if (result.description !== undefined)
          throw new Error('LogicFigureFrame accepts at most one LogicFigureFrameDescription.');

        result.description = child.props;
        return;
      }

      result.body.push(child);
    });
  };

  visit(children);

  return result;
};

/** 使用 Standard Surface + FlexLayout 作为逻辑图语义边界 */
export const LogicFigureFrame: FC<LogicFigureFrameProps> = props => {
  const { children, background, border, cornerRadius, padding, overflow, ...scopeProps } = props;
  const parts = readLogicFigureFrameParts(children);
  const hasCaption = parts.title !== undefined || parts.description !== undefined;

  const captionNode = hasCaption ? (
    <Scope defaults={{ reset: ['node'] }}>
      <FlexLayout direction="row" gap={4} alignItems="start">
        {parts.title !== undefined ? (
          <FlexLayoutItem>
            <Node
              position={[0, 0]}
              text={parts.title.children}
              style={{
                fill: 'none',
                stroke: 'none',
                textColor: parts.title.textColor ?? 'gray',
                opacity: parts.title.opacity ?? 1,
                font: { size: 12, weight: 'normal', ...parts.title.font },
              }}
              layout={{ padding: 0, margin: 0, minimumSize: 0 }}
            />
          </FlexLayoutItem>
        ) : null}
        {parts.description !== undefined ? (
          <FlexLayoutItem>
            <Node
              position={[0, 0]}
              text={parts.description.children}
              style={{
                fill: 'none',
                stroke: 'none',
                textColor: parts.description.textColor ?? 'gray',
                opacity: parts.description.opacity ?? 0.7,
                font: { size: 11, ...parts.description.font },
              }}
              layout={{ padding: 0, margin: 0, minimumSize: 0 }}
            />
          </FlexLayoutItem>
        ) : null}
      </FlexLayout>
    </Scope>
  ) : null;

  return (
    <Scope {...scopeProps}>
      <Surface
        padding={padding ?? logicFigureFrameDefaults.padding}
        cornerRadius={cornerRadius ?? logicFigureFrameDefaults.cornerRadius}
        overflow={overflow}
        background={{ ...logicFigureFrameDefaults.background, ...background }}
        border={{ ...logicFigureFrameDefaults.border, ...border }}
      >
        {captionNode !== null ? (
          <FlexLayout direction="column" gap={4} alignItems="start">
            <FlexLayoutItem>{captionNode}</FlexLayoutItem>
            <FlexLayoutItem>
              <Scope>{parts.body}</Scope>
            </FlexLayoutItem>
          </FlexLayout>
        ) : (
          <Scope>{parts.body}</Scope>
        )}
      </Surface>
    </Scope>
  );
};

LogicFigureFrame.displayName = 'LogicFigureFrame';

/** 声明逻辑图分组标题，只能作为 LogicFigureFrame 的直接组成部分 */
export const LogicFigureFrameTitle: FC<LogicFigureFrameTitleProps> = () => {
  throw new Error('LogicFigureFrameTitle must be used as a direct child of LogicFigureFrame.');
};

LogicFigureFrameTitle.displayName = 'LogicFigureFrameTitle';

/** 声明逻辑图分组说明，只能作为 LogicFigureFrame 的直接组成部分 */
export const LogicFigureFrameDescription: FC<LogicFigureFrameDescriptionProps> = () => {
  throw new Error('LogicFigureFrameDescription must be used as a direct child of LogicFigureFrame.');
};

LogicFigureFrameDescription.displayName = 'LogicFigureFrameDescription';
