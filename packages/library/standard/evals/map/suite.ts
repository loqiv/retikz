import { MapSchema } from '@retikz/standard/collection';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const mapSuite = subject(MapSchema, cases);
