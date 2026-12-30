import { RetikzPlotError } from '../../error';
import type { IRPlotMark, IRPlotMarkTarget } from '../../schemas';
import { PlotMark, ProjectionMode } from '../../schemas';
import { forEachLinkMarkTarget } from './link';

/** 校验单个视图内全部图元 `id` 唯一性，以及 `LinkMark` 对前序图元锚点引用的静态合法性与声明顺序 */
export const assertMarkTargetReferences = (
  marks: ReadonlyArray<IRPlotMark>,
  declarationOrder: ReadonlyArray<IRPlotMark> = marks,
): void => {
  const declarations = new Map<string, IRPlotMark>();
  for (const mark of marks) {
    if (mark.id === undefined) continue;
    if (declarations.has(mark.id)) throw new RetikzPlotError(`Duplicate mark id "${mark.id}"`);
    declarations.set(mark.id, mark);
  }

  const orderIndex = new Map<IRPlotMark, number>();
  for (let index = 0; index < declarationOrder.length; index += 1) {
    orderIndex.set(declarationOrder[index], index);
  }

  const assertMarkReference = (
    mark: Extract<IRPlotMark, { type: typeof PlotMark.Link }>,
    markOrder: number,
    role: string,
    reference: IRPlotMarkTarget,
  ): void => {
    const describeLinkContext = () => `mark "${mark.id ?? markOrder}" endpoint ${role} -> mark "${reference.mark}"`;
    const declaration = declarations.get(reference.mark);
    if (declaration === undefined) throw new RetikzPlotError(`Unknown target mark: ${describeLinkContext()}`);
    if ((orderIndex.get(declaration) ?? -1) >= markOrder)
      throw new RetikzPlotError(`Target mark must be declared before the connection: ${describeLinkContext()}`);
    if (declaration.type === PlotMark.Link)
      throw new RetikzPlotError(`Unsupported whole-path mark target: ${describeLinkContext()}`);
    if (declaration.anchorId === undefined)
      throw new RetikzPlotError(`Target mark does not expose anchorId: ${describeLinkContext()}`);
    if (mark.properties?.projection === ProjectionMode.Coordinate)
      throw new RetikzPlotError(`Mark references cannot use coordinate projection: ${describeLinkContext()}`);
  };

  for (const mark of marks) {
    if (mark.type !== PlotMark.Link) continue;
    const markOrder = orderIndex.get(mark) ?? -1;
    forEachLinkMarkTarget(mark, (role, target) => assertMarkReference(mark, markOrder, role, target));
  }
};
