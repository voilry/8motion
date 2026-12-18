import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import type {
  HealthClient,
  HealthPermission,
  HealthReadOptions,
  HealthRecordType,
} from './healthConnect';
import {
  getCachedDaySummary,
  getDaySummary,
  healthPermissionStatus,
  requestHealthPermissions,
  verifyQuestHealth,
} from './healthConnect';

const DATE = '2026-03-16';
const READ: HealthPermission[] = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'ExerciseSession' },
];

class FakeHealthClient implements HealthClient {
  sdk = 3;
  initialized = true;
  granted: HealthPermission[] = READ;
  requestGranted: HealthPermission[] = READ;
  records: Partial<Record<HealthRecordType, unknown[]>> = {};
  pagedSteps = false;
  readCalls = 0;
  grantedCalls = 0;

  initialize = async () => this.initialized;
  getSdkStatus = async () => this.sdk;
  getGrantedPermissions = async () => {
    this.grantedCalls += 1;
    return this.granted;
  };
  requestPermission = async () => this.requestGranted;
  readRecords = async (type: HealthRecordType, options: HealthReadOptions) => {
    this.readCalls += 1;
    if (type === 'Steps' && this.pagedSteps) {
      return options.pageToken
        ? { records: [{ count: 500 }] }
        : { records: [{ count: 1000 }], pageToken: 'next' };
    }
    return { records: this.records[type] ?? [] };
  };
}

function populatedClient(): FakeHealthClient {
  const client = new FakeHealthClient();
  client.pagedSteps = true;
  client.records.SleepSession = [
    {
      startTime: new Date(2026, 2, 16, 1, 0, 0).toISOString(),
      endTime: new Date(2026, 2, 16, 7, 0, 0).toISOString(),
    },
  ];
  client.records.ExerciseSession = [
    {
      startTime: new Date(2026, 2, 16, 12, 0, 0).toISOString(),
      endTime: new Date(2026, 2, 16, 12, 30, 0).toISOString(),
    },
  ];
  return client;
}

describe('Health Connect', () => {
  it('aggregates steps, sleep and exercise across pages without raw records', async () => {
    const client = populatedClient();
    const result = await getDaySummary(DATE, 1, client);
    expect(result).toEqual({
      status: 'available',
      summary: { steps: 1500, sleepMinutes: 360, exerciseMinutes: 30, workouts: 1 },
    });
    expect(client.readCalls).toBe(4); // two Steps pages + sleep + exercise
  });

  it('reports unavailable SDK and denied/partial permission honestly', async () => {
    const client = populatedClient();
    client.sdk = 1;
    expect(await healthPermissionStatus(client)).toBe('unavailable');
    client.sdk = 3;
    client.granted = [];
    expect(await healthPermissionStatus(client)).toBe('denied');
    expect((await getDaySummary(DATE, 1, client)).status).toBe('unavailable');
    expect(client.readCalls).toBe(0);

    client.requestGranted = READ.slice(0, 1);
    expect(await requestHealthPermissions(client)).toBe('denied');
    client.requestGranted = READ;
    expect(await requestHealthPermissions(client)).toBe('granted');
  });

  it('verifies thresholds only when health sharing and data are available', async () => {
    const db = freshTestDb();
    const client = populatedClient();
    new SettingsRepo(db).set('health_signals', true);
    expect(
      await verifyQuestHealth(db, { kind: 'health', metric: 'steps', minValue: 1000 }, DATE, client),
    ).toMatchObject({ status: 'met', observed: 1500, required: 1000 });
    expect(
      await verifyQuestHealth(db, { kind: 'health', metric: 'steps', minValue: 2000 }, DATE, client),
    ).toMatchObject({ status: 'not_met', observed: 1500, required: 2000 });
    expect(
      await verifyQuestHealth(
        db,
        { kind: 'health', metric: 'sleep_minutes', minValue: 300 },
        DATE,
        client,
      ),
    ).toMatchObject({ status: 'met', observed: 360 });
    expect(
      await verifyQuestHealth(
        db,
        { kind: 'health', metric: 'exercise_minutes', minValue: 45 },
        DATE,
        client,
      ),
    ).toMatchObject({ status: 'not_met', observed: 30 });
  });

  it('does not read when the signal is off and fails open after revocation', async () => {
    const db = freshTestDb();
    const client = populatedClient();
    expect(
      await verifyQuestHealth(db, { kind: 'health', metric: 'steps', minValue: 1 }, DATE, client),
    ).toEqual({ status: 'unverifiable', reason: 'disabled' });
    expect(client.readCalls).toBe(0);
    expect(client.grantedCalls).toBe(0);

    new SettingsRepo(db).set('health_signals', true);
    client.granted = [];
    expect(
      await verifyQuestHealth(db, { kind: 'health', metric: 'steps', minValue: 1 }, DATE, client),
    ).toEqual({ status: 'unverifiable', reason: 'unavailable' });
    expect(client.readCalls).toBe(0);
  });

  it('uses a short-lived day cache but checks permission before every cache hit', async () => {
    const db = freshTestDb();
    const client = populatedClient();
    const now = new Date(2026, 2, 16, 20, 0, 0).getTime();
    const first = await getCachedDaySummary(db, DATE, now, client);
    const second = await getCachedDaySummary(db, DATE, now + 1000, client);
    expect(first).toEqual(second);
    expect(client.readCalls).toBe(4);
    expect(client.grantedCalls).toBe(2);

    await getCachedDaySummary(db, DATE, now + 6 * 60_000, client);
    expect(client.readCalls).toBe(8);
    client.granted = [];
    const revoked = await getCachedDaySummary(db, DATE, now + 1000, client);
    expect(revoked).toEqual({ status: 'unavailable', reason: 'permission' });
    expect(client.readCalls).toBe(8);
  });

  it('rejects invalid dates and unsupported verification specs without reading', async () => {
    const client = populatedClient();
    expect(await getDaySummary('2026-02-30', 1, client)).toEqual({
      status: 'unavailable',
      reason: 'date',
    });
    const db = freshTestDb();
    new SettingsRepo(db).set('health_signals', true);
    expect(
      await verifyQuestHealth(db, { kind: 'health', metric: 'heart_rate', minValue: 1 }, DATE, client),
    ).toEqual({ status: 'unverifiable', reason: 'unsupported' });
    expect(client.readCalls).toBe(0);
  });
});
