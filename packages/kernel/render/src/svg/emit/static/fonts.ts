import type { SvgNode } from '../_shared';

/** 静态模式文档级主字体收集器：在未显式指定 `defaultFontFamily` 时统计全图文本字体并在严格等价前提下提升最高频字体 */
export class SvgStaticFontCollector {
  /** 按字体族分组的最终 `<text>` 节点映射表（按首次出现顺序保序，用于平票确定性决胜） */
  private readonly textNodesByFontFamilyMap = new Map<string, Array<SvgNode>>();
  private isAborted = false;

  /** 登记单个最终 `<text>` 节点；遇到未指定或依赖祖先级联上下文的字体时立即终止统计并释放已收集引用 */
  record(node: SvgNode, fontFamily: string | undefined, blocksAutoHoist: boolean): void {
    if (this.isAborted) return;
    if (blocksAutoHoist) {
      this.isAborted = true;
      this.textNodesByFontFamilyMap.clear();
      return;
    }
    if (fontFamily === undefined) return;
    const nodes = this.textNodesByFontFamilyMap.get(fontFamily);
    if (nodes) nodes.push(node);
    else this.textNodesByFontFamilyMap.set(fontFamily, [node]);
  }

  /** 若全图无祖先依赖字体且最高频字体出现 ≥ 2 次，删除匹配 `<text>` 节点上的重复 `font-family` 并返回提升值 */
  apply(): string | undefined {
    if (this.isAborted) return undefined;
    let dominantFont: string | undefined;
    let dominantNodes: Array<SvgNode> | undefined;
    for (const [font, nodes] of this.textNodesByFontFamilyMap) {
      if (nodes.length >= 2 && (dominantNodes === undefined || nodes.length > dominantNodes.length)) {
        dominantFont = font;
        dominantNodes = nodes;
      }
    }
    if (dominantFont === undefined || dominantNodes === undefined) return undefined;
    for (const textNode of dominantNodes) delete textNode.attrs['font-family'];
    return dominantFont;
  }
}
