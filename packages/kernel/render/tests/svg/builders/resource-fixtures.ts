import type { SceneResource } from '@retikz/core';

import { buildClipDefinition, buildPaintDefinition } from '../../../src/svg/builders';

type Resources = { resources: Array<SceneResource>; idFor: (id: string) => string };

export const renderClipDefs = ({ resources, idFor }: Resources) =>
  resources.flatMap(resource => (resource.kind === 'clip' ? [buildClipDefinition(resource, idFor(resource.id))] : []));

export const renderPaintDefs = ({ resources, idFor }: Resources) =>
  resources.flatMap(resource =>
    resource.kind === 'paint' ? [buildPaintDefinition(resource, idFor(resource.id))] : [],
  );
