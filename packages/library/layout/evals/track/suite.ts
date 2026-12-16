import { TrackLayoutSchema } from '../../src';
import { createLayoutSuite } from '../create-suite';
import { cases } from './cases/authoring.eval';
import { policies } from './cases/distribution.eval';

export const suite = createLayoutSuite(TrackLayoutSchema, [...cases, ...policies]);
