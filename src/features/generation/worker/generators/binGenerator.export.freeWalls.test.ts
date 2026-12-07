// @vitest-environment node
import { runExportIntegrity } from './__kernel-tests__/exportIntegrityRunner';
import { freeWalls } from './scenarios/freeWalls';

runExportIntegrity(freeWalls);
