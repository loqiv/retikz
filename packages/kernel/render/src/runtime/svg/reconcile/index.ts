export { mountDocumentPlan, reconcileDocumentPlan } from './full';
export type { MountedSvgDocumentPlan } from './full';
export {
  applyEntityPatchPlan,
  applyPureAttributeUpdates,
  canApplyEntityPatch,
  canUseEntityPatch,
  markSimpleScene,
  prepareEntityPatchPlan,
  preparePureAttributeUpdates,
} from './patch';
export type { PreparedAttributeUpdate, PreparedEntityPatchPlan, ScenePatch } from './patch';
