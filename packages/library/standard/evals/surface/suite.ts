import { SurfaceSchema } from '@retikz/standard/presentation';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const surfaceSuite = subject(SurfaceSchema, cases);
