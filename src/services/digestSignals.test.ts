import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import type {
  HealthClient,
  HealthPermission,
  HealthReadOptions,
  HealthRecordType,
} from './healthConnect';
import { collectDigestSignals } from './digestSignals';
import { setWatchBridge } from './nativeWatch';
import { FakeWatchBridge } from './watchBridgeTestkit';

const NOW = new Date(2026, 2, 16, 20, 0, 0);
const DATE = '2026-03-16';

class DigestHealthClient implements HealthClient {
  granted: HealthPermission[] = [
    { accessType: 'read', recordType: 'Steps' },
    { accessType: 'read', recordType: 'SleepSession' },
    { accessType: 'read', recordType: 'ExerciseSession' },
  ];
  readCalls = 0;
  initialize = async () => true;
  getSdkStatus = async () => 3;
  getGrantedPermissions = async () => this.granted;
  requestPermission = async () => this.granted;
  readRecords = async (type: HealthRecordType, _options: HealthReadOptions) => {
    this.readCalls += 1;
    if (type === 'Steps') return { records: [{ count: 1500 }] };
    if (type === 'SleepSession') {
      return {
        records: [
          {
            startTime: new Date(2026, 2, 16, 1, 0, 0).toISOString(),
            endTime: new Date(2026, 2, 16, 7, 0, 0).toISOString(),
          },
        ],
      };
    }
    return {
      records: [
        {
          startTime: new Date(2026, 2, 16, 12, 0, 0).toISOString(),
          endTime: new Date(2026, 2, 16, 12, 30, 0).toISOString(),
        },
      ],
    };
  };
}

describe('collectDigestSignals', () => {
  let bridge: FakeWatchBridge;
  beforeEach(() => {
    bridge = new FakeWatchBridge();
    setWatchBridge(bridge);
  });
  afterEach(() => setWatchBridge(null));

  it('reads nothing when both signals are off', async () => {
    const db = freshTestDb();
    const health = new DigestHealthClient();
    expect(await collectDigestSignals(db, NOW, health)).toBeNull();
    expect(bridge.digestCalls).toBe(0);
    expect(health.readCalls).toBe(0);
  });

  it('collects only normalized usage categories when usage alone is enabled', async () => {
    const db = freshTestDb();
    const health = new DigestHealthClient();
    new SettingsRepo(db).set('usage_signals', true);
    bridge.digest = {
      screenMinutes: 60,
      unlocks: 4,
      byCategory: { social: 42.4, video: 10, 'com.instagram.android': 99, other: 0 },
    };

    const result = await collectDigestSignals(db, NOW, health);
    expect(result).toContain('usage (opt-in): social 42m · video 10m');
    expect(result).not.toContain('instagram');
    expect(result).not.toContain('health:');
    expect(bridge.digestCalls).toBe(1);
    expect(health.readCalls).toBe(0);
  });

  it('does not request a usage digest without OS access', async () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('usage_signals', true);
    bridge.usageAccess = false;
    expect(await collectDigestSignals(db, NOW, new DigestHealthClient())).toBeNull();
    expect(bridge.digestCalls).toBe(0);
  });

  it('collects the health summary only when health alone is enabled', async () => {
    const db = freshTestDb();
    const health = new DigestHealthClient();
    new SettingsRepo(db).set('health_signals', true);
    const result = await collectDigestSignals(db, NOW, health);
    expect(result).toBe('health: 1500 steps · sleep 6h 00m · 1 workout');
    expect(health.readCalls).toBe(3);
    expect(bridge.digestCalls).toBe(0);
    expect(new SettingsRepo(db).get<Record<string, unknown>>('health_day_summaries')).toHaveProperty(
      DATE,
    );
  });

  it('omits health after permission revocation', async () => {
    const db = freshTestDb();
    const health = new DigestHealthClient();
    health.granted = [];
    new SettingsRepo(db).set('health_signals', true);
    expect(await collectDigestSignals(db, NOW, health)).toBeNull();
    expect(health.readCalls).toBe(0);
  });
});
