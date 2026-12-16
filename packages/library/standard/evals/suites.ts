import { blockSuites } from './block/cases/block.eval';
import { entitiesSuites } from './block/cases/entities.eval';
import { collectionSuites } from './collection/cases/collection.eval';
import { presentationSuites } from './presentation/cases/presentation.eval';
import { shapeSuites } from './shape/cases/shape.eval';

export const suites = [...shapeSuites, ...presentationSuites, ...collectionSuites, ...blockSuites, ...entitiesSuites];
