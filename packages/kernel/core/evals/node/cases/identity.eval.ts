import type { NodeEvalCase } from '../suite';

/** 身份与结构 */
export const identityCases: Array<NodeEvalCase> = [
  {
    id: 'NA001',
    task: '创建一个使用默认外形和默认局部位置的节点，不添加文字或其他设置。',
    expected: {
      type: 'node',
    },
    mustOmit: ['id', 'text', 'children'],
  },
  {
    id: 'NA002',
    task: '创建主标识为 source 的节点；让 upstream、origin 这两个引用名也指向同一个节点，不能复制节点。',
    expected: {
      type: 'node',
      id: 'source',
      aliasIds: ['upstream', 'origin'],
    },
  },
  {
    id: 'NA003',
    task: '给节点保留业务附加信息：recordId 为 r7，enabled 为 true，score 为 0，extra 为 null，tags 为 ["a",2]，payload 为 {"nested":{"v":false}}。这些内容不应变成绘制属性。',
    expected: {
      type: 'node',
      meta: {
        recordId: 'r7',
        enabled: true,
        score: 0,
        extra: null,
        tags: ['a', 2],
        payload: {
          nested: {
            v: false,
          },
        },
      },
    },
    mustOmit: ['id', 'style'],
  },
  {
    id: 'NA004',
    task: '创建一个圆形节点，不指定其他样式。',
    expected: {
      type: 'node',
      shape: 'circle',
    },
  },
  {
    id: 'NA005',
    task: '创建一个椭圆形节点，不指定其他样式。',
    expected: {
      type: 'node',
      shape: 'ellipse',
    },
  },
  {
    id: 'NA006',
    task: '创建一个菱形节点，不指定其他样式。',
    expected: {
      type: 'node',
      shape: 'diamond',
    },
  },
  {
    id: 'NA007',
    task: '创建一个正五边形节点，不指定其他样式。',
    expected: {
      type: 'node',
      shape: { type: 'polygon', params: { sides: 5 } },
    },
  },
  {
    id: 'NA008',
    task: '宿主已经注册名为 ticket 的节点外形；使用它，并将宿主提供的参数对象 {"notch":3,"flags":[true,null],"details":{"mode":"stub"}} 原样交给外形，不推断参数的几何含义。',
    expected: {
      type: 'node',
      shape: {
        type: 'ticket',
        params: {
          notch: 3,
          flags: [true, null],
          details: {
            mode: 'stub',
          },
        },
      },
    },
    mustOmit: ['style'],
  },
  {
    id: 'NA009',
    task: '节点画成菱形，但连接线与它相接时统一按圆形连接表面处理；不要改变实际显示外形。',
    expected: {
      type: 'node',
      shape: 'diamond',
      boundary: 'circle',
    },
  },
  {
    id: 'NA010',
    task: '节点使用已注册的 ticket 外形，并显式要求连接表面跟随这个视觉外形。',
    expected: {
      type: 'node',
      shape: 'ticket',
      boundary: 'shape',
    },
  },
  {
    id: 'NA011',
    task: '使用矩形视觉外形；宿主已注册名为 portRing 的连接边界，给它原样传入参数 {"gap":2}。',
    expected: {
      type: 'node',
      shape: 'rectangle',
      boundary: {
        type: 'portRing',
        params: {
          gap: 2,
        },
      },
    },
  },
  {
    id: 'NA012',
    task: '通过矩形外形自身的参数把圆角半径设为 6，不使用节点顶层的圆角设置。',
    expected: { type: 'node', shape: { type: 'rectangle', params: { cornerRadius: 6 } } },
  },
  {
    id: 'NA013',
    task: '使用椭圆外形，显式指定等轴外接内容盒，不使用圆形简写。',
    expected: { type: 'node', shape: { type: 'ellipse', params: { circumscribe: 'equal' } } },
  },
  {
    id: 'NA014',
    task: '显式指定椭圆按内容盒比例外接，不省略外接策略。',
    expected: { type: 'node', shape: { type: 'ellipse', params: { circumscribe: 'proportional' } } },
  },
  {
    id: 'NA015',
    task: '正六边形的顶点起始方向自转 30 度，顶点圆角半径 2；不要旋转整个节点。',
    expected: { type: 'node', shape: { type: 'polygon', params: { sides: 6, rotate: 30, cornerRadius: 2 } } },
  },
  {
    id: 'NA016',
    task: '使用四边的 polygon 参数绘制宽高比为 2 的菱形，不使用菱形简写或旋转。',
    expected: { type: 'node', shape: { type: 'polygon', params: { sides: 4, aspectRatio: 2 } } },
  },
  {
    id: 'NA017',
    task: '圆形连接面按视觉外接框拟合，向外扩 3，不设置视觉外形。',
    expected: { type: 'node', boundary: { type: 'circle', params: { fit: 'bounds', gap: 3 } } },
  },
  {
    id: 'NA018',
    task: '显式指定椭圆连接面紧贴视觉形状的安全包络，再向内缩 1。',
    expected: { type: 'node', boundary: { type: 'ellipse', params: { fit: 'tight', gap: -1 } } },
  },
  {
    id: 'NA019',
    task: '指定矩形连接面，显式按视觉外接框拟合，向外扩 2。',
    expected: { type: 'node', boundary: { type: 'rectangle', params: { fit: 'bounds', gap: 2 } } },
  },
  {
    id: 'NA020',
    task: '创建同级键为 halo 的纯绘制节点，不发布名称或布局贡献，不修改指针命中策略。',
    expected: { type: 'node', key: 'halo', paintOnly: true },
    counterexample: {
      expected: { type: 'node', key: 'halo', pointerEvents: 'none' },
      reason: '禁用指针命中不等于排除布局贡献',
    },
  },
  {
    id: 'NA021',
    task: '节点引用名为 hub，同级键为 slot。保留布局，只禁用指针命中。',
    expected: { type: 'node', id: 'hub', key: 'slot', pointerEvents: 'none' },
    counterexample: {
      expected: { type: 'node', id: 'slot', key: 'hub', pointerEvents: 'none' },
      reason: '同级键和引用名不能对调',
    },
  },
];
