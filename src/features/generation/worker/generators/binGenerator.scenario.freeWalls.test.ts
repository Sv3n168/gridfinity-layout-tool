// @vitest-environment node
import { runScenarios } from './__kernel-tests__/scenarioRunner';
import { freeWalls } from './scenarios/freeWalls';

runScenarios(freeWalls);
