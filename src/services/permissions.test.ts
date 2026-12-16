import { freshTestDb } from '../data/testUtils';
import {
  readPermissions,
  recheckAvailablePermissions,
  recheckPermission,
  requestPermission,
  skipPermission,
  type PermissionAdapter,
} from './permissions';

const adapter = (status: 'granted' | 'denied' | 'unavailable'): PermissionAdapter => ({
  getStatus: async () => status,
  request: async () => 'denied',
});

describe('permission state machine', () => {
  it('starts unknown without touching platform APIs', () => {
    const db = freshTestDb();
    expect(readPermissions(db)).toEqual({
      usage: 'unknown',
      battery: 'unknown',
      notifications: 'unknown',
      health: 'unknown',
    });
  });

  it('persists skip without pretending access was granted', () => {
    const db = freshTestDb();
    expect(skipPermission(db, 'health').health).toBe('skipped');
    expect(readPermissions(db).health).toBe('skipped');
  });

  it('does not request when access is already granted or unavailable', async () => {
    const db = freshTestDb();
    let requests = 0;
    const granted: PermissionAdapter = {
      getStatus: async () => 'granted',
      request: async () => {
        requests += 1;
        return 'denied';
      },
    };
    expect(await requestPermission(db, 'notifications', granted)).toBe('granted');

    const unavailable = adapter('unavailable');
    expect(await requestPermission(db, 'usage', unavailable)).toBe('unavailable');
    expect(requests).toBe(0);
    expect(readPermissions(db)).toMatchObject({ notifications: 'granted', usage: 'unavailable' });
  });

  it('rechecks without triggering a prompt', async () => {
    const db = freshTestDb();
    let requests = 0;
    const adapter: PermissionAdapter = {
      getStatus: async () => 'denied',
      request: async () => {
        requests += 1;
        return 'granted';
      },
    };
    expect(await recheckPermission(db, 'notifications', adapter)).toBe('denied');
    expect(requests).toBe(0);
  });

  it('records a platform request denial faithfully', async () => {
    const db = freshTestDb();
    expect(await requestPermission(db, 'notifications', adapter('denied'))).toBe('denied');
  });

  it('rechecks all adapters and never marks missing adapters as granted', async () => {
    const db = freshTestDb();
    const result = await recheckAvailablePermissions(db, {
      notifications: adapter('granted'),
    });
    expect(result).toEqual({
      usage: 'unavailable',
      battery: 'unavailable',
      notifications: 'granted',
      health: 'unavailable',
    });
  });
});
