import { EllipseSchema } from '@retikz/standard/shape';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const ellipseSuite = subject(EllipseSchema, cases);
