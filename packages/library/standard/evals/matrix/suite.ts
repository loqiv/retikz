import { MatrixSchema } from '@retikz/standard/collection';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const matrixSuite = subject(MatrixSchema, cases);
