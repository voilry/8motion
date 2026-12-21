/**
 * Background worker registration tests (agent.md 15.3, T10.3).
 * The native modules are mocked so registration/sync behavior is exercised in
 * Node without loading Expo's native runtime.
 */
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import { freshTestDb } from '../data/testUtils';
import { MetaRepo } from '../data/repositories/settings';
import { DEFAULT_SCHEDULE, writeSchedule } from './appSettings';
import { ONBOARDING_COMPLETE_KEY } from './onboarding';
import {
  AUTO_RUN_MINIMUM_INTERVAL_MINUTES,
  AUTO_RUN_TASK_NAME,
  syncAutoRunWorker,
} from './autoRunTask';

jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskDefined: jest.fn(() => false),
  isTaskRegisteredAsync: jest.fn(async () => false),
}));

jest.mock('expo-background-task', () => ({
  BackgroundTaskStatus: { Available: 2, Restricted: 1 },
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  getStatusAsync: jest.fn(async () => 2),
  registerTaskAsync: jest.fn(async () => undefined),
  unregisterTaskAsync: jest.fn(async () => undefined),
}));

const mockDefineTask = TaskManager.defineTask as jest.Mock;
const mockIsTaskRegistered = TaskManager.isTaskRegisteredAsync as jest.Mock;
const mockGetStatus = BackgroundTask.getStatusAsync as jest.Mock;
const mockRegister = BackgroundTask.registerTaskAsync as jest.Mock;
const mockUnregister = BackgroundTask.unregisterTaskAsync as jest.Mock;

function readyDb(autoRun: boolean, onboarded = true) {
  const db = freshTestDb();
  if (onboarded) new MetaRepo(db).set(ONBOARDING_COMPLETE_KEY, '1');
  writeSchedule(db, { ...DEFAULT_SCHEDULE, autoRun });
  return db;
}

describe('auto-run worker registration', () => {
  beforeEach(() => {
    mockGetStatus.mockResolvedValue(2);
    mockIsTaskRegistered.mockResolvedValue(true);
    mockRegister.mockClear();
    mockUnregister.mockClear();
  });

  it('defines the task at module load with the 15-minute minimum', async () => {
    expect(mockDefineTask).toHaveBeenCalledWith(AUTO_RUN_TASK_NAME, expect.any(Function));

    const status = await syncAutoRunWorker(readyDb(true));
    expect(mockRegister).toHaveBeenCalledWith(AUTO_RUN_TASK_NAME, {
      minimumInterval: AUTO_RUN_MINIMUM_INTERVAL_MINUTES,
    });
    expect(status).toEqual({ available: true, wanted: true, registered: true });
  });

  it('unregisters when auto-run is off or onboarding is incomplete', async () => {
    const off = await syncAutoRunWorker(readyDb(false));
    expect(off).toEqual({ available: true, wanted: false, registered: false });
    expect(mockUnregister).toHaveBeenCalledWith(AUTO_RUN_TASK_NAME);
    expect(mockRegister).not.toHaveBeenCalled();

    const preOnboarding = await syncAutoRunWorker(readyDb(true, false));
    expect(preOnboarding.wanted).toBe(false);
  });

  it('reports unavailable honestly when background work is restricted', async () => {
    mockGetStatus.mockResolvedValue(1);
    const status = await syncAutoRunWorker(readyDb(true));
    expect(status).toEqual({ available: false, wanted: true, registered: false });
    expect(mockRegister).not.toHaveBeenCalled();
  });
});
