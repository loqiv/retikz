import type { Lang } from '@/i18n';

import cliPackagesRef from '../../../../../../../../packages/_tooling/cli/skills/retikz/references/packages.md?raw';
import cliSkill from '../../../../../../../../packages/_tooling/cli/skills/retikz/SKILL.md?raw';
import coreLabelsExample from '../../../../../../../../packages/kernel/core/skills/retikz-core/examples/labels-and-marks.json?raw';
import corePaintExample from '../../../../../../../../packages/kernel/core/skills/retikz-core/examples/paint-and-clip.json?raw';
import corePathStepsExample from '../../../../../../../../packages/kernel/core/skills/retikz-core/examples/path-steps.json?raw';
import coreShowcaseExample from '../../../../../../../../packages/kernel/core/skills/retikz-core/examples/showcase.json?raw';
import coreManifest from '../../../../../../../../packages/kernel/core/skills/retikz-core/manifest.json?raw';
import coreHostRef from '../../../../../../../../packages/kernel/core/skills/retikz-core/references/host.md?raw';
import coreNodesRef from '../../../../../../../../packages/kernel/core/skills/retikz-core/references/nodes.md?raw';
import corePaintRef from '../../../../../../../../packages/kernel/core/skills/retikz-core/references/paint.md?raw';
import corePathsRef from '../../../../../../../../packages/kernel/core/skills/retikz-core/references/paths.md?raw';
import coreScopesRef from '../../../../../../../../packages/kernel/core/skills/retikz-core/references/scopes.md?raw';
import coreGenerator from '../../../../../../../../packages/kernel/core/skills/retikz-core/scripts/generate-scene.js?raw';
import coreSkill from '../../../../../../../../packages/kernel/core/skills/retikz-core/SKILL.md?raw';
import texShowcase from '../../../../../../../../packages/kernel/tex/skills/retikz-tex/examples/showcase.json?raw';
import texSkill from '../../../../../../../../packages/kernel/tex/skills/retikz-tex/SKILL.md?raw';
import extensionConnectionsExample from '../../../../../../../../packages/library/extension/skills/retikz-extension/examples/connections.json?raw';
import extensionRibbonsExample from '../../../../../../../../packages/library/extension/skills/retikz-extension/examples/ribbons.json?raw';
import extensionWindowsExample from '../../../../../../../../packages/library/extension/skills/retikz-extension/examples/windows.json?raw';
import extensionManifest from '../../../../../../../../packages/library/extension/skills/retikz-extension/manifest.json?raw';
import extensionAnimationRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/animation.md?raw';
import extensionArrowsMarksRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/arrows-marks.md?raw';
import extensionBoundariesRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/boundaries.md?raw';
import extensionClipsRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/clips.md?raw';
import extensionHostRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/host.md?raw';
import extensionPatternsRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/patterns.md?raw';
import extensionRibbonsRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/ribbons.md?raw';
import extensionShapesRef from '../../../../../../../../packages/library/extension/skills/retikz-extension/references/shapes.md?raw';
import extensionSkill from '../../../../../../../../packages/library/extension/skills/retikz-extension/SKILL.md?raw';
import layoutShowcase from '../../../../../../../../packages/library/layout/skills/retikz-layout/examples/showcase.json?raw';
import layoutManifest from '../../../../../../../../packages/library/layout/skills/retikz-layout/manifest.json?raw';
import layoutPlacement from '../../../../../../../../packages/library/layout/skills/retikz-layout/references/placement.md?raw';
import layoutSkill from '../../../../../../../../packages/library/layout/skills/retikz-layout/SKILL.md?raw';
import standardCardsExample from '../../../../../../../../packages/library/standard/skills/retikz-standard/examples/cards.json?raw';
import standardCollectionsExample from '../../../../../../../../packages/library/standard/skills/retikz-standard/examples/collections.json?raw';
import standardGuidesExample from '../../../../../../../../packages/library/standard/skills/retikz-standard/examples/guides.json?raw';
import standardOutlinesExample from '../../../../../../../../packages/library/standard/skills/retikz-standard/examples/outlines.json?raw';
import standardManifest from '../../../../../../../../packages/library/standard/skills/retikz-standard/manifest.json?raw';
import standardCards from '../../../../../../../../packages/library/standard/skills/retikz-standard/references/cards.md?raw';
import standardCollections from '../../../../../../../../packages/library/standard/skills/retikz-standard/references/collections.md?raw';
import standardEntities from '../../../../../../../../packages/library/standard/skills/retikz-standard/references/entities.md?raw';
import standardHost from '../../../../../../../../packages/library/standard/skills/retikz-standard/references/host.md?raw';
import standardPresentation from '../../../../../../../../packages/library/standard/skills/retikz-standard/references/presentation.md?raw';
import standardShapes from '../../../../../../../../packages/library/standard/skills/retikz-standard/references/shapes.md?raw';
import standardSkill from '../../../../../../../../packages/library/standard/skills/retikz-standard/SKILL.md?raw';
import type { SkillEntry, SkillLocalizedText, SkillTreeNode } from './types';

/** 提取 YAML frontmatter 中的简单键值对（name / description） */
const parseFrontmatter = (raw: string): { name?: string; description?: string } => {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};

  const result: { name?: string; description?: string } = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^(name|description):\s*(.+?)\s*$/);
    if (!field) continue;
    const value = field[2].replace(/^['"]|['"]$/g, '');
    if (field[1] === 'name') result.name = value;
    else result.description = value;
  }

  return result;
};

const createSkillMarkdownEntry = (
  id: string,
  packagePath: string,
  content: string,
  fallbackTitle: string,
  zhDescription: string,
  fallbackEnDescription: string,
): SkillEntry => {
  const meta = parseFrontmatter(content);

  return {
    id,
    kind: 'skill',
    packagePath,
    format: 'markdown',
    title: meta.name ?? fallbackTitle,
    description: {
      zh: zhDescription,
      en: meta.description ?? fallbackEnDescription,
    },
    content,
  };
};

/** 从随包参考文件名派生文档树路径和安装路径。 */
const referenceEntry = (
  owner: 'core' | 'extension',
  title: string,
  content: string,
  description: SkillEntry['description'],
): SkillEntry => {
  const id = `references/${title}`;
  return {
    id,
    kind: 'reference',
    format: 'markdown',
    title,
    packagePath: `@retikz/${owner}/skills/retikz-${owner}/${id}`,
    description,
    content,
  };
};

/** 随包 Skill 目录真源映射，直接从仓库包内文件加载 */
export const PACKAGE_SKILLS = {
  'retikz-core': [
    createSkillMarkdownEntry(
      'SKILL.md',
      '@retikz/core/skills/retikz-core/SKILL.md',
      coreSkill,
      'retikz-core',
      '按绘图需求查找 Core 能力，编写 JSON IR 并导出 SVG 或 Canvas PNG。',
      'Find Core features by drawing task, write JSON IR and export SVG or Canvas PNG.',
    ),
    {
      id: 'manifest.json',
      kind: 'manifest',
      packagePath: '@retikz/core/skills/retikz-core/manifest.json',
      format: 'json',
      title: 'manifest.json',
      description: {
        zh: '声明 @retikz/core 可查询的 5 个核心 IR 组件清单（scene、scope、node、coordinate、path）及其对应 Zod Schema 导出名。',
        en: 'Catalog of the 5 queryable @retikz/core IR components (scene, scope, node, coordinate, path) and their Zod schema export names.',
      },
      content: coreManifest,
    },
    referenceEntry('core', 'paint.md', corePaintRef, {
      zh: '渐变、图案、投影与描边。',
      en: 'Gradients, patterns, shadows and strokes.',
    }),
    referenceEntry('core', 'nodes.md', coreNodesRef, {
      zh: '节点形状、锚点、标签与文本布局。',
      en: 'Node shapes, anchors, labels and text layout.',
    }),
    referenceEntry('core', 'paths.md', corePathsRef, {
      zh: '路径步骤、路由、箭头、标记与标注。',
      en: 'Path steps, routing, arrows, marks and labels.',
    }),
    referenceEntry('core', 'scopes.md', coreScopesRef, {
      zh: '分组变换、样式继承、标识与动画轨道。',
      en: 'Group transforms, inherited styles, identity and animation tracks.',
    }),
    referenceEntry('core', 'host.md', coreHostRef, {
      zh: '在应用中注册自定义定义，生成动画轨道。',
      en: 'Register custom definitions and build animation tracks in a host.',
    }),
    {
      id: 'examples/paint-and-clip.json',
      kind: 'example',
      packagePath: '@retikz/core/skills/retikz-core/examples/paint-and-clip.json',
      format: 'json',
      title: 'paint-and-clip.json',
      description: {
        zh: '用线性渐变铺底，裁剪点阵纹理，再用径向渐变和投影表现球体的明暗与层次。',
        en: 'Layer a clipped dot pattern over a linear gradient and shade a sphere with a radial gradient and shadow.',
      },
      content: corePaintExample,
    },
    {
      id: 'examples/labels-and-marks.json',
      kind: 'example',
      packagePath: '@retikz/core/skills/retikz-core/examples/labels-and-marks.json',
      format: 'json',
      title: 'labels-and-marks.json',
      description: {
        zh: '相对定位两个节点，用引线标注端点，并沿弯曲路径的切线放置箭头。',
        en: 'Position two nodes relative to each other, add leader labels and place arrows along a curved path.',
      },
      content: coreLabelsExample,
    },
    {
      id: 'examples/path-steps.json',
      kind: 'example',
      packagePath: '@retikz/core/skills/retikz-core/examples/path-steps.json',
      format: 'json',
      title: 'path-steps.json',
      description: {
        zh: '用二次和三次贝塞尔曲线围出填充轮廓，对比 smooth 过点、bend 弯曲和 arc 圆弧。',
        en: 'Close a filled outline with Bézier curves and compare smooth through-points, a bend and a circular arc.',
      },
      content: corePathStepsExample,
    },
    {
      id: 'examples/showcase.json',
      kind: 'example',
      packagePath: '@retikz/core/skills/retikz-core/examples/showcase.json',
      format: 'json',
      title: 'showcase.json',
      description: {
        zh: '用根级 theme（tokens、dark、defaults、classes）与 scope、node、coordinate 航点展示支持明暗切换的 Client → Gateway → Service 请求响应流程。',
        en: 'Client → Gateway → Service request/response scene using root theme (tokens, dark, defaults, classes), scope, nodes, a named waypoint coordinate, and a dashed curved return path.',
      },
      content: coreShowcaseExample,
    },
    {
      id: 'scripts/generate-scene.js',
      kind: 'script',
      packagePath: '@retikz/core/skills/retikz-core/scripts/generate-scene.js',
      format: 'javascript',
      title: 'generate-scene.js',
      description: {
        zh: '根据目标列表计算画幅和节点位置，用根级 theme（tokens、defaults、classes）统一样式，批量生成曲线连线并写出紧凑的 scene.json。',
        en: 'Compute the frame and node positions from a destination list, share styling via root theme (tokens, defaults, classes), generate curved routes, and write compact JSON IR to scene.json.',
      },
      content: coreGenerator,
    },
  ],
  'retikz-extension': [
    createSkillMarkdownEntry(
      'SKILL.md',
      '@retikz/extension/skills/retikz-extension/SKILL.md',
      extensionSkill,
      'retikz-extension',
      '选择形状、连接面、路径装饰、裁剪、图案、流带和动画。',
      'Choose shapes, ports, path decorations, clips, patterns, ribbons and animation tracks.',
    ),
    {
      id: 'manifest.json',
      kind: 'manifest',
      format: 'json',
      title: 'manifest.json',
      packagePath: '@retikz/extension/skills/retikz-extension/manifest.json',
      description: { zh: '查找可查询的参数和流带分支。', en: 'Look up parameter schemas and ribbon branches.' },
      content: extensionManifest,
    },
    referenceEntry('extension', 'shapes.md', extensionShapesRef, {
      zh: '选择节点轮廓，设置形状参数与专属锚点。',
      en: 'Choose outlines, shape parameters and named anchors.',
    }),
    referenceEntry('extension', 'boundaries.md', extensionBoundariesRef, {
      zh: '指定连线落点、端口与连接面。',
      en: 'Set connection points, ports and boundaries.',
    }),
    referenceEntry('extension', 'arrows-marks.md', extensionArrowsMarksRef, {
      zh: '设置端点箭头和沿线标记的方向、尺寸与参数。',
      en: 'Set orientation, size and parameters for arrowheads and path marks.',
    }),
    referenceEntry('extension', 'clips.md', extensionClipsRef, {
      zh: '用局部轮廓和复合裁剪创建窗口与孔洞。',
      en: 'Create windows and holes with local and compound clips.',
    }),
    referenceEntry('extension', 'patterns.md', extensionPatternsRef, {
      zh: '选择重复图案，设置颜色、间距和尺寸。',
      en: 'Choose repeating motifs, colors, spacing and size.',
    }),
    referenceEntry('extension', 'ribbons.md', extensionRibbonsRef, {
      zh: '控制流带的宽度、端帽、采样和标签。',
      en: 'Control ribbon width, caps, sampling and labels.',
    }),
    referenceEntry('extension', 'animation.md', extensionAnimationRef, {
      zh: '将动画预设写成 JSON 轨道。',
      en: 'Translate animation presets into JSON tracks.',
    }),
    referenceEntry('extension', 'host.md', extensionHostRef, {
      zh: '在应用中注册扩展定义，自定义流带轮廓与端帽。',
      en: 'Register extension definitions and customize ribbon profiles and caps in a host.',
    }),
    {
      id: 'examples/connections.json',
      kind: 'example',
      format: 'json',
      title: 'connections.json',
      packagePath: '@retikz/extension/skills/retikz-extension/examples/connections.json',
      description: { zh: '在两个节点之间绘制带箭头和刻度的连线。', en: 'Connect two nodes with arrows and ticks.' },
      content: extensionConnectionsExample,
    },
    {
      id: 'examples/windows.json',
      kind: 'example',
      format: 'json',
      title: 'windows.json',
      packagePath: '@retikz/extension/skills/retikz-extension/examples/windows.json',
      description: {
        zh: '用裁剪和填充图案围绕旋转的星形绘制圆环。',
        en: 'Frame a rotating star with a clipped pattern.',
      },
      content: extensionWindowsExample,
    },
    {
      id: 'examples/ribbons.json',
      kind: 'example',
      format: 'json',
      title: 'ribbons.json',
      packagePath: '@retikz/extension/skills/retikz-extension/examples/ribbons.json',
      description: { zh: '对照中心线和双边界流带。', en: 'Compare centerline and two-edge ribbons.' },
      content: extensionRibbonsExample,
    },
  ],
  'retikz-standard': [
    createSkillMarkdownEntry(
      'SKILL.md',
      '@retikz/standard/skills/retikz-standard/SKILL.md',
      standardSkill,
      'retikz-standard',
      '从尺寸、数据或字段创建标准组件，并按需查阅示例。',
      'Build components from dimensions, data or fields and open recipes as needed.',
    ),
    {
      id: 'manifest.json',
      kind: 'manifest',
      format: 'json',
      title: 'manifest.json',
      packagePath: '@retikz/standard/skills/retikz-standard/manifest.json',
      description: { zh: '查找内置组件名称与输入契约。', en: 'Find component names and their input contracts.' },
      content: standardManifest,
    },
    {
      id: 'references/shapes.md',
      kind: 'reference',
      format: 'markdown',
      title: 'shapes.md',
      packagePath: '@retikz/standard/skills/retikz-standard/references/shapes.md',
      description: { zh: '按尺寸和角度构造轮廓。', en: 'Construct outlines from dimensions and angles.' },
      content: standardShapes,
    },
    {
      id: 'references/presentation.md',
      kind: 'reference',
      format: 'markdown',
      title: 'presentation.md',
      packagePath: '@retikz/standard/skills/retikz-standard/references/presentation.md',
      description: { zh: '对齐网格、刻度、图例与外框。', en: 'Align grids, ticks, legends and frames.' },
      content: standardPresentation,
    },
    {
      id: 'references/collections.md',
      kind: 'reference',
      format: 'markdown',
      title: 'collections.md',
      packagePath: '@retikz/standard/skills/retikz-standard/references/collections.md',
      description: {
        zh: '直接展示 JSON 数据，排列队列、栈、分支序列和有序树。',
        en: 'Display JSON data and arrange queues, stacks, branching sequences and ordered trees.',
      },
      content: standardCollections,
    },
    {
      id: 'references/cards.md',
      kind: 'reference',
      format: 'markdown',
      title: 'cards.md',
      packagePath: '@retikz/standard/skills/retikz-standard/references/cards.md',
      description: { zh: '组合标题、分区、字段和页脚。', en: 'Compose headings, sections, fields and footers.' },
      content: standardCards,
    },
    {
      id: 'references/entities.md',
      kind: 'reference',
      format: 'markdown',
      title: 'entities.md',
      packagePath: '@retikz/standard/skills/retikz-standard/references/entities.md',
      description: {
        zh: '区分声明、实例、函数和模块。',
        en: 'Distinguish declarations, instances, functions and modules.',
      },
      content: standardEntities,
    },
    {
      id: 'references/host.md',
      kind: 'reference',
      format: 'markdown',
      title: 'host.md',
      packagePath: '@retikz/standard/skills/retikz-standard/references/host.md',
      description: {
        zh: '在 JavaScript 宿主中注册组件和自定义卡片。',
        en: 'Register components and custom cards in JavaScript.',
      },
      content: standardHost,
    },
    {
      id: 'examples/outlines.json',
      kind: 'example',
      format: 'json',
      title: 'outlines.json',
      packagePath: '@retikz/standard/skills/retikz-standard/examples/outlines.json',
      description: {
        zh: '用尺寸叠放圆、环形扇片、八边形与星形。',
        en: 'Layer a circle, ring segment, octagon and star by size.',
      },
      content: standardOutlinesExample,
    },
    {
      id: 'examples/guides.json',
      kind: 'example',
      format: 'json',
      title: 'guides.json',
      packagePath: '@retikz/standard/skills/retikz-standard/examples/guides.json',
      description: { zh: '渲染带坐标网格与图例的测点。', en: 'Render a station with a coordinate grid and key.' },
      content: standardGuidesExample,
    },
    {
      id: 'examples/collections.json',
      kind: 'example',
      format: 'json',
      title: 'collections.json',
      packagePath: '@retikz/standard/skills/retikz-standard/examples/collections.json',
      description: { zh: '比较分支序列、矩阵与队列。', en: 'Compare a branching chain, matrix and queue.' },
      content: standardCollectionsExample,
    },
    {
      id: 'examples/cards.json',
      kind: 'example',
      format: 'json',
      title: 'cards.json',
      packagePath: '@retikz/standard/skills/retikz-standard/examples/cards.json',
      description: { zh: '并排查看仪器卡和函数卡。', en: 'Compare an instrument card and a function card.' },
      content: standardCardsExample,
    },
  ],
  'retikz-layout': [
    createSkillMarkdownEntry(
      'SKILL.md',
      '@retikz/layout/skills/retikz-layout/SKILL.md',
      layoutSkill,
      'retikz-layout',
      '在场景中排列子图元，让标签换行、面板跨列或多行共享列宽。',
      'Arrange scene children in wrapping groups, spanning panels or aligned rows.',
    ),
    {
      id: 'manifest.json',
      kind: 'manifest',
      format: 'json',
      title: 'manifest.json',
      packagePath: '@retikz/layout/skills/retikz-layout/manifest.json',
      description: {
        zh: '查询四种布局容器的名称和输入 Schema。',
        en: 'Find the query names and input schemas for all four containers.',
      },
      content: layoutManifest,
    },
    {
      id: 'references/placement.md',
      kind: 'reference',
      format: 'markdown',
      title: 'placement.md',
      packagePath: '@retikz/layout/skills/retikz-layout/references/placement.md',
      description: {
        zh: '查阅间距优先级、槽位对齐、容器注册和宿主辅助线。',
        en: 'Check spacing precedence, slot alignment, container registration and host guides.',
      },
      content: layoutPlacement,
    },
    {
      id: 'examples/showcase.json',
      kind: 'example',
      format: 'json',
      title: 'showcase.json',
      packagePath: '@retikz/layout/skills/retikz-layout/examples/showcase.json',
      description: {
        zh: '渲染包含流程、状态徽章和测试结果的嵌套布局。',
        en: 'Render nested containers for a pipeline, a status badge and test results.',
      },
      content: layoutShowcase,
    },
  ],
  'retikz-tex': [
    createSkillMarkdownEntry(
      'SKILL.md',
      '@retikz/tex/skills/retikz-tex/SKILL.md',
      texSkill,
      'retikz-tex',
      '在 Core 文本中排版 LaTeX，用局部着色对应图中对象，并通过 CLI 校验和导出。',
      'Typeset LaTeX in Core text, match terms to diagram elements with color, and validate and export with the CLI.',
    ),
    {
      id: 'examples/showcase.json',
      kind: 'example',
      packagePath: '@retikz/tex/skills/retikz-tex/examples/showcase.json',
      format: 'json',
      title: 'showcase.json',
      description: { zh: '圆面积的行内与独立公式。', en: 'Inline and display formulas for the area of a circle.' },
      content: texShowcase,
    },
  ],
  retikz: [
    createSkillMarkdownEntry(
      'SKILL.md',
      '@retikz/cli/skills/retikz/SKILL.md',
      cliSkill,
      'retikz',
      '使用已安装的 retikz CLI 提供的 Schema 与能力，编写、诊断并渲染 Retikz JSON 场景。',
      'Author, diagnose and render Retikz JSON scenes using the schema and providers available in the installed retikz CLI.',
    ),
    {
      id: 'references/packages.md',
      kind: 'reference',
      packagePath: '@retikz/cli/skills/retikz/references/packages.md',
      format: 'markdown',
      title: 'packages.md',
      description: {
        zh: 'CLI 支持查询与渲染的包清单及常用命令速查（覆盖 doctor、schema、validate 与 render）。',
        en: 'Package and command reference listing supported packages and doctor, schema, validate, and render commands.',
      },
      content: cliPackagesRef,
    },
  ],
} as const satisfies Record<string, ReadonlyArray<SkillEntry>>;

/** 受支持的随包 Skill 名称 */
export type PackageSkillName = keyof typeof PACKAGE_SKILLS;

/** 按当前站点语言解析卡片描述 */
export const resolveSkillDescription = (description: SkillLocalizedText, lang: Lang): string => description[lang];

/** 按当前文件相对路径解析同 Skill 内的目标文件 id */
export const resolveRelativeSkillEntryId = (
  currentId: string,
  href: string,
  entries: ReadonlyArray<SkillEntry>,
): string | undefined => {
  if (/^(?:https?:|mailto:|\/|#)/i.test(href)) return undefined;

  const cleanHref = href.split('#')[0]?.split('?')[0] ?? '';
  if (!cleanHref) return undefined;

  const baseSegments = currentId.split('/').slice(0, -1);
  const resolvedSegments = [...baseSegments];
  for (const segment of cleanHref.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') resolvedSegments.pop();
    else resolvedSegments.push(segment);
  }

  const targetId = resolvedSegments.join('/');
  return entries.some(entry => entry.id === targetId) ? targetId : undefined;
};

type MutableFolderNode = {
  type: 'folder';
  path: string;
  name: string;
  children: Array<MutableFolderNode | { type: 'file'; entry: SkillEntry }>;
};

/** 按条目相对路径自动构建目录树，保留原声明顺序 */
export const buildSkillTree = (entries: ReadonlyArray<SkillEntry>): ReadonlyArray<SkillTreeNode> => {
  const roots: Array<MutableFolderNode | { type: 'file'; entry: SkillEntry }> = [];
  const folders = new Map<string, MutableFolderNode>();

  for (const entry of entries) {
    const segments = entry.id.split('/');
    let container = roots;
    let currentPath = '';

    for (let index = 0; index < segments.length - 1; index++) {
      const name = segments[index];
      currentPath = currentPath ? `${currentPath}/${name}` : name;
      let folder = folders.get(currentPath);
      if (!folder) {
        folder = { type: 'folder', path: currentPath, name, children: [] };
        folders.set(currentPath, folder);
        container.push(folder);
      }
      container = folder.children;
    }

    container.push({ type: 'file', entry });
  }

  return roots;
};
