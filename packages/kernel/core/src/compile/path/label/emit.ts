import type { Position } from '@retikz/math';

import type { GroupPrimitive, ScenePrimitive, TextPrimitive } from '../../../contract';
import type { CanonicalPathLabel, PathResolution } from '../../../resolve';
import { combineOpacity } from '../../../resolve';
import type { ClipRegistry } from '../../resource';
import { emitTextBlock } from '../../text';
import type { CompiledTextBlockLayout } from '../../text';
import { visitPathLabels } from './layout';
import type {
  PathLabelContent,
  PathLabelSlots,
  PreparedPathLabelLayout,
  PreparedPathLabelEmit,
  PlacedPathLabel,
} from './types';

/** 局部标签内容的原点坐标 */
const LOCAL_LABEL_ORIGIN: Position = [0, 0];

/** 空步骤标签绘制槽位共享哨兵 */
const EMPTY_LABEL_EMIT: PreparedPathLabelEmit = {};

const identityRound = (value: number): number => value;

/** 标签局部内容发射上下文 */
type PathLabelContentEmitContext = Readonly<{
  hostOpacity: number | undefined;
  registerClipPath?: ClipRegistry['registerPath'];
  round: (value: number) => number;
}>;

/** 在原点产生可复用的文本和公式内容，保留未舍入坐标；局部裁区按当前精度登记 */
const emitPathLabelContent = (
  canon: CanonicalPathLabel,
  block: CompiledTextBlockLayout,
  context: PathLabelContentEmitContext,
): PathLabelContent => {
  const { hostOpacity, registerClipPath, round } = context;
  return emitTextBlock(
    block,
    {
      lines: canon.text.lines,
      color: canon.text.color,
      opacity: combineOpacity(canon.opacity, hostOpacity),
      textAlign: canon.text.textAlign,
    },
    LOCAL_LABEL_ORIGIN,
    {
      round: identityRound,
      lineHeightFactor: canon.text.lineHeight / canon.text.font.size,
      registerClipPath:
        registerClipPath === undefined
          ? undefined
          : path =>
              registerClipPath({
                ...path,
                commands: path.commands.map(command =>
                  'to' in command ? { ...command, to: [round(command.to[0]), round(command.to[1])] } : command,
                ),
              }),
    },
  );
};

/** 将单个局部文本或公式图元平移并按场景精度舍入 */
const placePathLabelItem = (
  primitive: TextPrimitive | GroupPrimitive,
  dx: number,
  dy: number,
  round: (value: number) => number,
): TextPrimitive | GroupPrimitive => {
  if (primitive.type === 'text')
    return {
      ...primitive,
      x: round(dx + primitive.x),
      y: round(dy + primitive.y),
      lineHeight: round(primitive.lineHeight),
      measuredWidth: round(primitive.measuredWidth),
      measuredHeight: round(primitive.measuredHeight),
    };
  if (primitive.clipRef !== undefined)
    return {
      type: 'group',
      transforms: [{ kind: 'translate', x: round(dx), y: round(dy) }],
      children: [
        {
          ...primitive,
          ...(primitive.transforms && { transforms: primitive.transforms.map(transform => ({ ...transform })) }),
          children: primitive.children.map(child =>
            child.type === 'text' || child.type === 'group' ? placePathLabelItem(child, 0, 0, round) : child,
          ),
        },
      ],
    };
  return {
    ...primitive,
    // 字形子组保留公式局部坐标，不重复应用标签偏移或场景舍入。
    children: primitive.children.map(child =>
      child.type === 'group' ? placePathLabelItem(child, 0, 0, identityRound) : child,
    ),
    transforms: primitive.transforms?.map(transform =>
      transform.kind === 'translate'
        ? { ...transform, x: round(dx + transform.x), y: round(dy + transform.y) }
        : { ...transform },
    ),
  };
};

/** 将局部内容移到当前标签位置，保持顶层文本和公式图元的既有结构 */
const placePathLabelContent = (
  content: PathLabelContent,
  placement: PlacedPathLabel,
  round: (value: number) => number,
): ScenePrimitive => {
  const { left, top, transforms } = placement;
  const children = content.map(primitive => placePathLabelItem(primitive, left, top, round));
  return transforms === undefined
    ? children.length === 1
      ? children[0]
      : { type: 'group', children }
    : { type: 'group', transforms: transforms.map(transform => ({ ...transform })), children };
};

/** 使用局部内容或已放置图元，补齐本次标签绘制 */
export const emitPathLabels = (
  resolution: PathResolution,
  layouts: Required<PathLabelSlots<PreparedPathLabelLayout>>,
  context: Readonly<{
    round: (value: number) => number;
    registerClipPath?: ClipRegistry['registerPath'];
    prepared?: PathLabelSlots<PreparedPathLabelEmit>;
  }>,
) => {
  const { round, registerClipPath, prepared } = context;
  const slots: Required<PathLabelSlots<PreparedPathLabelEmit>> = {
    steps:
      layouts.steps.length === 0 ? [] : new Array<PreparedPathLabelEmit>(layouts.steps.length).fill(EMPTY_LABEL_EMIT),
    host: layouts.host.length === 0 ? [] : new Array<PreparedPathLabelEmit>(layouts.host.length).fill(EMPTY_LABEL_EMIT),
  };
  const primitives: Array<ScenePrimitive> = [];
  const contentContext: PathLabelContentEmitContext = {
    hostOpacity: resolution.canonicalPath.opacity,
    registerClipPath,
    round,
  };
  visitPathLabels(resolution, layouts, (label, layout, kind, index) => {
    const cached = prepared?.[kind]?.[index];
    if (layout?.placement === undefined || layout.placement === null) {
      slots[kind][index] = { ...cached, overall: null };
      return;
    }
    if (cached?.overall !== undefined) {
      slots[kind][index] = cached;
      if (cached.overall !== null) primitives.push(cached.overall);
      return;
    }
    const content =
      cached?.content ??
      (layout.measurement === undefined ? undefined : emitPathLabelContent(label, layout.measurement, contentContext));
    if (content === undefined) {
      slots[kind][index] = { ...cached, overall: null };
      return;
    }
    const overall = placePathLabelContent(content, layout.placement, round);
    slots[kind][index] = { ...cached, content, overall };
    primitives.push(overall);
  });
  return { slots, primitives };
};
