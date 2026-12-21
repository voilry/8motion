/**
 * Background task registration for auto-run (agent.md 15.3, T10.3).
 *
 * One expo-background-task worker (15-minute minimum interval) is registered
 * only while onboarding is complete and the schedule's auto-run toggle is on.
 * WorkManager decides the real cadence; the worker itself re-checks every
 * condition, so a late or early wakeup is harmless.
 */
import type { SqlDatabase } from '../data/db/driver';
import { readSchedule } from './appSettings';
import { onboardingStatus } from './onboarding';
import { runAutoRun } from './autoRun';
import { logger } from './logger';

export const AUTO_RUN_TASK_NAME = 'eightmotion-auto-run';
export const AUTO_RUN_MINIMUM_INTERVAL_MINUTES = 15;

type TaskManagerModule = typeof import('expo-task-manager');
type BackgroundTaskModule = typeof import('expo-background-task');

function loadTaskManager(): TaskManagerModule | null {
  try {
    // Lazy so Node tests and non-native environments never load native modules.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-task-manager') as TaskManagerModule;
  } catch {
    return null;
  }
}

function loadBackgroundTask(): BackgroundTaskModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-background-task') as BackgroundTaskModule;
  } catch {
    return null;
  }
}

let taskDefined = false;

/** Define the TaskManager task once at module load, as headless runs require. */
export function defineAutoRunTask(): boolean {
  if (taskDefined) return true;
  const TaskManager = loadTaskManager();
  if (!TaskManager || typeof TaskManager.defineTask !== 'function') return false;
  try {
    if (TaskManager.isTaskDefined?.(AUTO_RUN_TASK_NAME)) {
      taskDefined = true;
      return true;
    }
    TaskManager.defineTask(AUTO_RUN_TASK_NAME, async () => {
      const BackgroundTask = loadBackgroundTask();
      try {
        // Lazy so importing this module never opens SQLite or loads its native
        // layer before the task actually runs.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { getDatabase } = require('../data/db/singleton') as typeof import('../data/db/singleton');
        const db = getDatabase();
        await runAutoRun(db);
        return BackgroundTask?.BackgroundTaskResult.Success ?? 1;
      } catch (error) {
        logger.warn('auto-run', 'background task failed', { error: String(error) });
        return BackgroundTask?.BackgroundTaskResult.Failed ?? 2;
      }
    });
    taskDefined = true;
    return true;
  } catch (error) {
    logger.warn('auto-run', 'could not define background task', { error: String(error) });
    return false;
  }
}

export interface AutoRunWorkerStatus {
  available: boolean;
  wanted: boolean;
  registered: boolean;
}

/** Register or unregister the worker to match the current schedule. */
export async function syncAutoRunWorker(db: SqlDatabase): Promise<AutoRunWorkerStatus> {
  const wanted = onboardingStatus(db).complete && readSchedule(db).autoRun;
  const TaskManager = loadTaskManager();
  const BackgroundTask = loadBackgroundTask();
  if (!TaskManager || !BackgroundTask || !defineAutoRunTask()) {
    return { available: false, wanted, registered: false };
  }
  try {
    if (!wanted) {
      await BackgroundTask.unregisterTaskAsync(AUTO_RUN_TASK_NAME);
      return { available: true, wanted, registered: false };
    }
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
      return { available: false, wanted, registered: false };
    }
    await BackgroundTask.registerTaskAsync(AUTO_RUN_TASK_NAME, {
      minimumInterval: AUTO_RUN_MINIMUM_INTERVAL_MINUTES,
    });
    const registered = await TaskManager.isTaskRegisteredAsync(AUTO_RUN_TASK_NAME);
    return { available: true, wanted, registered };
  } catch (error) {
    logger.warn('auto-run', 'background task sync failed', { error: String(error) });
    return { available: false, wanted, registered: false };
  }
}

// Define at module scope so a headless background launch registers the handler.
defineAutoRunTask();
