import { defineScenario } from '../__kernel-tests__/scenarioTypes';
import type { ScenarioCase } from '../__kernel-tests__/scenarioTypes';

const wall = (id: string, x0: number, y0: number, x1: number, y1: number, heightMm: number) => ({
  id,
  x0,
  y0,
  x1,
  y1,
  heightMm,
  thicknessMm: 1.2,
});

export const freeWalls: ScenarioCase[] = [
  defineScenario('free walls', 'one straight wall ending mid-bin', {
    assert: 'structural',
    params: { width: 2, depth: 2, height: 5, freeWalls: [wall('fw1', 20, 0, 20, 40, 18)] },
  }),
  defineScenario('free walls', 'a diagonal wall and a low one', {
    assert: 'structural',
    params: {
      width: 3,
      depth: 2,
      height: 6,
      freeWalls: [wall('fw1', 10, 5, 90, 60, 25), wall('fw2', 60, 0, 60, 30, 6)],
    },
  }),
  defineScenario('free walls', 'beside grid dividers on a half-unit bin', {
    assert: 'structural',
    params: {
      width: 2.5,
      depth: 1.5,
      height: 4,
      compartments: { cols: 2, rows: 1, cells: [0, 1], thickness: 0.8 },
      freeWalls: [wall('fw1', 0, 30, 95, 30, 12)],
    },
  }),
  defineScenario('free walls', 'a shortened grid divider', {
    assert: 'structural',
    params: {
      width: 2,
      depth: 2,
      height: 6,
      compartments: {
        cols: 2,
        rows: 1,
        cells: [0, 1],
        thickness: 1.2,
        dividerOverrides: [
          { compartmentA: 0, compartmentB: 1, offsetStart: 0, offsetEnd: 0, heightMm: 15 },
        ],
      },
    },
  }),
];
