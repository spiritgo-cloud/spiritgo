import { afterEach, beforeEach, vi } from 'vitest';
import { createDemoSimulationState, saveSimState } from '../../services/localSimulationAdapter';

export const TEST_OPEN_WITA_MS = Date.parse('2026-11-28T10:00:00+08:00');

export function setupSpiritGoFlowClock(): void {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(TEST_OPEN_WITA_MS);
    saveSimState(createDemoSimulationState(TEST_OPEN_WITA_MS));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
}
