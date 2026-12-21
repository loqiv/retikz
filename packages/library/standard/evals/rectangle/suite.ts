import { RectangleSchema } from '@retikz/standard/shape';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const rectangleSuite = subject(RectangleSchema, cases);
