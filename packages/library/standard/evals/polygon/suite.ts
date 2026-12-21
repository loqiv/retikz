import { PolygonSchema } from '@retikz/standard/shape';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const polygonSuite = subject(PolygonSchema, cases);
