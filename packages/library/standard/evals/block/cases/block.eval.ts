import * as block from '../../../src/block';
import { subject } from '../../subject';

export const blockSuites = [
  subject(block.BlockSchema, [
    {
      id: 'block-card',
      task: '卡片标识 user，强调色 blue，备注 N，内距4，圆角6，white 背景填充，red 边框描边，裁剪，固定宽120，间隙3，交叉轴居中，主轴靠前。唯一子项是头部，内含主标题 T。',
      expected: {
        namespace: 'standard',
        type: 'block',
        id: 'user',
        color: 'blue',
        note: 'N',
        padding: 4,
        cornerRadius: 6,
        background: { fill: 'white' },
        border: { stroke: 'red' },
        overflow: 'clip',
        size: { x: { kind: 'fixed', value: 120 } },
        gap: 3,
        alignItems: 'center',
        justifyContent: 'start',
        children: [
          {
            namespace: 'standard',
            type: 'blockHeader',
            children: [{ namespace: 'standard', type: 'blockTitle', text: 'T' }],
          },
        ],
      },
      wrong: { gap: 4 },
    },
    {
      id: 'block-empty',
      task: '明确声明空子列表的卡片，允许溢出。',
      expected: { namespace: 'standard', type: 'block', children: [], overflow: 'visible' },
      wrong: { overflow: 'clip' },
    },
  ]),
  subject(block.BlockHeaderSchema, [
    {
      id: 'blockHeader-sides',
      task: '头部前后缀分别为原点文字节点 A、B，内容间隔2，外层间隔6，内容依次为主标题 T 和描述 D。',
      expected: {
        namespace: 'standard',
        type: 'blockHeader',
        prefix: { type: 'node', position: [0, 0], text: 'A' },
        suffix: { type: 'node', position: [0, 0], text: 'B' },
        contentGap: 2,
        gap: 6,
        children: [
          { namespace: 'standard', type: 'blockTitle', text: 'T' },
          { namespace: 'standard', type: 'blockDescription', text: 'D' },
        ],
      },
      wrong: {
        prefix: { type: 'node', position: [0, 0], text: 'B' },
        suffix: { type: 'node', position: [0, 0], text: 'A' },
      },
    },
    {
      id: 'blockHeader-sparse',
      task: '仅设前缀为原点文字节点 B，不提供子项。',
      expected: { namespace: 'standard', type: 'blockHeader', prefix: { type: 'node', position: [0, 0], text: 'B' } },
      wrong: { prefix: { type: 'node', position: [0, 0], text: 'A' } },
      mustOmit: ['children'],
    },
  ]),
  subject(block.BlockContentSchema, [
    {
      id: 'blockContent-section',
      task: '主体间隔3，唯一子项为标题 S 的分区，内含仅值为 V 的字段。',
      expected: {
        namespace: 'standard',
        type: 'blockContent',
        gap: 3,
        children: [
          {
            namespace: 'standard',
            type: 'blockSection',
            title: 'S',
            children: [{ namespace: 'standard', type: 'blockField', value: 'V' }],
          },
        ],
      },
      wrong: { gap: 5 },
    },
    {
      id: 'blockContent-nodes',
      task: '主体直接依次放原点文字节点 B 和 A。',
      expected: {
        namespace: 'standard',
        type: 'blockContent',
        children: [
          { type: 'node', position: [0, 0], text: 'B' },
          { type: 'node', position: [0, 0], text: 'A' },
        ],
      },
      wrong: {
        children: [
          { type: 'node', position: [0, 0], text: 'A' },
          { type: 'node', position: [0, 0], text: 'B' },
        ],
      },
    },
  ]),
  subject(block.BlockFooterSchema, [
    {
      id: 'blockFooter-actions',
      task: '尾部主轴靠后，依次放原点文字节点 A、B。',
      expected: {
        namespace: 'standard',
        type: 'blockFooter',
        justifyContent: 'end',
        children: [
          { type: 'node', position: [0, 0], text: 'A' },
          { type: 'node', position: [0, 0], text: 'B' },
        ],
      },
      wrong: { justifyContent: 'start' },
    },
    {
      id: 'blockFooter-sparse',
      task: '空尾部内距3，省略子项。',
      expected: { namespace: 'standard', type: 'blockFooter', padding: 3 },
      wrong: { padding: 0 },
    },
  ]),
  subject(block.BlockSectionSchema, [
    {
      id: 'blockSection-hidden',
      task: '分区标识 p，保留标题 T 但隐藏标题文字，摘要字符串 S，脚注 F，字段横排，列权重2比3。唯一字段仅字符串值 V。',
      expected: {
        namespace: 'standard',
        type: 'blockSection',
        id: 'p',
        title: 'T',
        hideTitle: true,
        summary: 'S',
        footnote: 'F',
        fieldDirection: 'row',
        columnRatio: [2, 3],
        children: [{ namespace: 'standard', type: 'blockField', value: 'V' }],
      },
      wrong: { hideTitle: false },
    },
    {
      id: 'blockSection-drawing',
      task: '分区摘要用原点文字节点 B，字段上下排，无标题。',
      expected: {
        namespace: 'standard',
        type: 'blockSection',
        summary: { type: 'node', position: [0, 0], text: 'B' },
        fieldDirection: 'column',
      },
      wrong: { fieldDirection: 'row' },
      mustOmit: ['title'],
    },
  ]),
  subject(block.BlockFieldSchema, [
    {
      id: 'blockField-ports',
      task: '字段标识 score，横排，列权重1比3，左锚外扩2右锚外扩5。标签字符串 X，值为文字色 blue 的文本对象 Y。',
      expected: {
        namespace: 'standard',
        type: 'blockField',
        id: 'score',
        direction: 'row',
        columnRatio: [1, 3],
        anchorOutset: { left: 2, right: 5 },
        label: 'X',
        value: { text: 'Y', style: { textColor: 'blue' } },
      },
      wrong: { anchorOutset: { left: 5, right: 2 } },
    },
    {
      id: 'blockField-vertical',
      task: '字段上下排，标签为文本对象 X，值为字符串 V。',
      expected: { namespace: 'standard', type: 'blockField', direction: 'column', label: { text: 'X' }, value: 'V' },
      wrong: { direction: 'row' },
    },
    {
      id: 'blockField-bare',
      task: '仅给字段字符串值 V。',
      expected: { namespace: 'standard', type: 'blockField', value: 'V' },
      wrong: { value: 'X' },
      mustOmit: ['label'],
    },
  ]),
  subject(block.BlockTitleSchema, [
    {
      id: 'blockTitle-title',
      task: '卡片主标题字符串 T，标识 t。',
      expected: { namespace: 'standard', type: 'blockTitle', text: 'T', id: 't' },
      wrong: { text: 't' },
    },
    {
      id: 'blockTitle-style',
      task: '卡片主标题字符串 X，文字色 blue。',
      expected: { namespace: 'standard', type: 'blockTitle', text: 'X', style: { textColor: 'blue' } },
      wrong: { text: 'Y' },
    },
  ]),
  subject(block.BlockDescriptionSchema, [
    {
      id: 'blockDescription-hint',
      task: '卡片描述字符串 D，不加样式。',
      expected: { namespace: 'standard', type: 'blockDescription', text: 'D' },
      wrong: { text: 'T' },
      mustOmit: ['style'],
    },
    {
      id: 'blockDescription-style',
      task: '卡片描述字符串 x，字号10。',
      expected: { namespace: 'standard', type: 'blockDescription', text: 'x', style: { font: { size: 10 } } },
      wrong: { style: { font: { size: 12 } } },
    },
  ]),
  subject(block.CodeBlockFieldsSchema, [
    {
      id: 'codeBlockFields-shell',
      task: '自定义实体公共外框名 C，强调色 red，备注 R，图标和尾饰保持缺省。',
      expected: { name: 'C', color: 'red', note: 'R' },
      wrong: { note: 'D' },
      mustOmit: ['icon', 'trail'],
    },

    {
      id: 'codeBlockFields-art',
      task: '只给自定义代码块公共字段，名称 C，说明 D，图标用原点文字节点 A，显式隐藏尾饰。',
      expected: { name: 'C', description: 'D', icon: { type: 'node', position: [0, 0], text: 'A' }, trail: null },
      wrong: { icon: null, trail: { type: 'node', position: [0, 0], text: 'A' } },
    },
    {
      id: 'codeBlockFields-none',
      task: '名称 C，隐藏图标，尾饰用原点文字节点 B。',
      expected: { name: 'C', icon: null, trail: { type: 'node', position: [0, 0], text: 'B' } },
      wrong: { trail: null },
    },
  ]),
  subject(block.CodePropertySchema, [
    {
      id: 'codeProperty-flags',
      task: '属性名 p，标识 key，类型文本 T，说明 D，可选且只读。',
      expected: { name: 'p', id: 'key', typeText: 'T', description: 'D', optional: true, readonly: true },
      wrong: { optional: false },
    },
    {
      id: 'codeProperty-bare',
      task: '仅声明属性名 id，不显式指定可选或只读。',
      expected: { name: 'id' },
      wrong: { name: 'key' },
      mustOmit: ['optional', 'readonly'],
    },
  ]),
  subject(block.CodeMethodSchema, [
    {
      id: 'codeMethod-steps',
      task: '方法名 run，标识 m。签名说明 S，唯一参数 x，类型文本 T，说明 D，可选，返回类型 R。逻辑标识 l，标题 L，按步骤先读后写，步骤文字分别为读、写。',
      expected: {
        name: 'run',
        id: 'm',
        signature: {
          description: 'S',
          parameters: [{ name: 'x', typeText: 'T', description: 'D', optional: true }],
          returnType: 'R',
        },
        logic: { id: 'l', title: 'L', body: { kind: 'steps', steps: ['读', '写'] } },
      },
      wrong: { logic: { id: 'l', title: 'L', body: { kind: 'steps', steps: ['写', '读'] } } },
    },
    {
      id: 'codeMethod-empty',
      task: '方法 f，签名明确无参数，逻辑正文是单段文本 reset。',
      expected: { name: 'f', signature: { parameters: [] }, logic: { body: { kind: 'text', text: 'reset' } } },
      wrong: { signature: {} },
    },
    {
      id: 'codeMethod-unspecified',
      task: '方法 g，签名全部未指定。',
      expected: { name: 'g', signature: {} },
      wrong: { signature: { parameters: [] } },
      mustOmit: ['signature.parameters'],
    },
  ]),
];
