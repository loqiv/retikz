import { RibbonPathSchema, extensionRibbonCapDefinitions } from '../src';
import { resolveRibbonCapRegistry } from '../src/ribbon/cap-registry';
import { BUILTIN_RIBBON_WIDTH_PROFILES, resolveRibbonWidthProfileRegistry } from '../src/ribbon/profile-registry';
import { boundarySuites } from './boundary/cases/parameters.eval';
import { clipSuites } from './clips.eval';
import { markSuites } from './mark/cases/parameters.eval';
import { construction } from './ribbon/construction.eval';
import { hostCases } from './ribbon/host.eval';
import { profileCapSuites } from './ribbon/profiles-caps.eval';
import { projectRibbon } from './ribbon/projection';
import { shapeSuites } from './shapes.eval';
import { subject } from './subject';

const profiles = resolveRibbonWidthProfileRegistry(BUILTIN_RIBBON_WIDTH_PROFILES);
const caps = resolveRibbonCapRegistry(extensionRibbonCapDefinitions);
export const ribbon = subject(RibbonPathSchema, [...construction, ...hostCases], {
  project: projectRibbon,
  validateBindings: ({ kindOptions }) => {
    if (kindOptions.mode === 'boundary') return;
    const { width, start, end } = kindOptions;
    if (width.kind === 'profile') profiles.get(width.name)?.paramsSchema?.parse(width.params ?? {});
    for (const { cap } of [start, end]) caps.get(cap.name)?.paramsSchema.parse(cap.params ?? {});
  },
});

export const suites = [ribbon, ...shapeSuites, ...profileCapSuites, ...clipSuites, ...boundarySuites, ...markSuites];
