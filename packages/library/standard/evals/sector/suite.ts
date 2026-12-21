import { SectorSchema } from '@retikz/standard/shape';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const sectorSuite = subject(SectorSchema, cases);
