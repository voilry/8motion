import type { UsageDigest } from '../../modules/system-eyes/src';
import type { WatchBridge } from './nativeWatch';

/** In-memory native bridge used by service tests; drain is two-phase like Kotlin. */
export class FakeWatchBridge implements WatchBridge {
  version = 1;
  usageAccess = true;
  digest: UsageDigest | null = null;
  rawEvents = '';
  budgetMirror: string | null = null;
  rulesJson = '[]';
  candidatesJson = '[]';
  overridesJson = '{}';
  overlayEnabled = false;
  watcherEnabled = false;
  startCalls = 0;
  stopCalls = 0;
  ackCalls = 0;
  drainCalls = 0;
  digestCalls = 0;
  shownPayload: string | null = null;

  getModuleVersion = () => this.version;
  hasUsageAccess = async () => this.usageAccess;
  openUsageAccessSettings = () => undefined;
  getTodayUsageDigest = async () => {
    this.digestCalls += 1;
    return this.digest;
  };
  getUsageMinutes = async () => ({});
  syncRules = (json: string) => {
    this.rulesJson = json;
    return (JSON.parse(json) as unknown[]).length;
  };
  syncBudgetMirror = (json: string) => {
    this.budgetMirror = json;
  };
  getBudgetMirror = () => this.budgetMirror;
  drainEvents = () => {
    this.drainCalls += 1;
    return this.rawEvents;
  };
  ackEvents = () => {
    this.ackCalls += 1;
    this.rawEvents = '';
  };
  eventsFilePath = () => '/test/events.jsonl';
  syncCategoryOverrides = (json: string) => {
    this.overridesJson = json;
  };
  syncInterruptCandidates = (json: string) => {
    this.candidatesJson = json;
  };
  setOverlayEnabled = (enabled: boolean) => {
    this.overlayEnabled = enabled;
  };
  setWatcherEnabled = (enabled: boolean) => {
    this.watcherEnabled = enabled;
  };
  startWatcher = () => {
    this.startCalls += 1;
  };
  stopWatcher = () => {
    this.stopCalls += 1;
  };
  showInterrupt = (json: string) => {
    this.shownPayload = json;
  };
  canUseFullScreenIntent = async () => true;
  openFullScreenIntentSettings = () => undefined;
  canDrawOverlays = async () => false;
  openOverlaySettings = () => undefined;
  isIgnoringBatteryOptimizations = async () => false;
  openBatteryOptimizationSettings = () => undefined;
  canScheduleExactAlarms = async () => false;
  openExactAlarmSettings = () => undefined;
  openAutoStartSettings = () => true;
}
