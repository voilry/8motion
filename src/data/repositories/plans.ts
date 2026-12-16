/**
 * Plans repository. Inserting a compiled plan is one transaction:
 * plan + dungeons + quests + sealed events + questions.
 */
import type { SqlDatabase } from '../db/driver';
import { withTransaction } from '../db/driver';
import type { Plan } from '../../engine/types';
import type { CompiledPlan } from '../../engine/plan/compile';
import { MARKET } from '../../engine/constants';

export type PlanStatus = 'validated' | 'active' | 'amended' | 'closed' | 'reviewed';

export class PlansRepo {
  constructor(private readonly db: SqlDatabase) {}

  /** Atomically persist a compiled plan. Idempotent per planId. */
  insertCompiled(plan: Plan, compiled: CompiledPlan, model?: string): void {
    withTransaction(this.db, () => {
      const existing = this.db.first('SELECT id FROM plans WHERE id = ?', [plan.planId]);
      if (existing) return; // idempotent: same plan inserted twice is a no-op

      this.db.run(
        `INSERT INTO plans (id, created_at, for_dates_json, status, source, model, plan_json, validation_errors_json, tokens_in, tokens_out)
         VALUES (?, ?, ?, 'active', ?, ?, ?, NULL, NULL, NULL)`,
        [
          plan.planId,
          plan.generatedAt,
          JSON.stringify(plan.forDates),
          plan.source,
          model ?? null,
          JSON.stringify(plan),
        ],
      );

      const dungeonsByKey = new Map(plan.dungeons.map((d) => [d.key, d]));
      for (const dungeon of compiled.dungeons) {
        const src = dungeonsByKey.get(dungeon.key)!;
        this.db.run(
          `INSERT INTO dungeons (id, plan_id, local_key, local_date, name, rank, theme, state, window_start, window_end, reward_json, failure_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            dungeon.id,
            plan.planId,
            dungeon.key,
            dungeon.day,
            dungeon.name,
            dungeon.rank,
            dungeon.theme,
            dungeon.state,
            src.window.start,
            src.window.end,
            JSON.stringify({ rewardIntent: src.rewardIntent }),
            JSON.stringify({ failureOutcome: src.failureOutcome }),
          ],
        );
      }

      for (const quest of compiled.quests) {
        this.db.run(
          `INSERT INTO quests (
             id, plan_id, dungeon_id, local_key, local_date, floor_index, is_boss, kind,
             title, objective, target_json, timer_json, state,
             reward_json, stakes_json, cue, two_min_version, identity_vote,
             need_tag, effort_min, intensity, category, verification_json,
             predicted_p, lines_json, sealed, condition_json, window_json
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            quest.id,
            plan.planId,
            quest.dungeonId,
            quest.key,
            quest.day,
            quest.floorIndex,
            quest.isBoss ? 1 : 0,
            quest.kind,
            quest.title,
            quest.objective,
            JSON.stringify(quest.target),
            JSON.stringify(quest.timer),
            quest.state,
            JSON.stringify({ rewardMultiplier: quest.rewardMultiplier }),
            JSON.stringify(quest.stakes),
            quest.cue,
            quest.twoMinVersion,
            quest.identityVote,
            quest.needTag,
            quest.effortMin,
            quest.intensity,
            quest.category,
            JSON.stringify(quest.verification),
            quest.predictedP,
            JSON.stringify(quest.lines),
            quest.state === 'sealed' ? 1 : 0,
            null,
            null,
          ],
        );
      }

      for (const ev of compiled.sealedEvents) {
        this.db.run(
          `INSERT INTO sealed_events (id, plan_id, local_date, type, payload_ref, condition_json, window_start, window_end, max_fires, fire_at, state)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sealed')`,
          [
            ev.id,
            plan.planId,
            ev.day,
            ev.type,
            ev.payloadRef,
            JSON.stringify(ev.condition),
            ev.window.start,
            ev.window.end,
            ev.maxFires,
            ev.fireAt,
          ],
        );
      }

      for (const q of compiled.questions) {
        const src = plan.questions.find(
          (p) => p.key === q.key && (p.day ?? plan.forDates[0]) === q.day,
        );
        this.db.run(
          `INSERT INTO question_cards (
             id, plan_id, local_key, local_date, type, prompt, options_json,
             min_value, max_value, target_file, reason, state
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
          [
            q.id,
            plan.planId,
            q.key,
            q.day,
            src?.type ?? 'text',
            src?.prompt ?? '',
            src?.options ? JSON.stringify(src.options) : null,
            src?.min ?? null,
            src?.max ?? null,
            src?.targetFile ?? 'user/patterns.md',
            src?.reason ?? '',
          ],
        );
      }

      // Themed market stock: AI names/blurbs, code owns the price (T7.5).
      if (plan.marketStock && plan.marketStock.length > 0) {
        this.db.run('DELETE FROM market_stock WHERE plan_id = ?', [plan.planId]);
        const prices = MARKET.price as Record<string, number>;
        for (const item of plan.marketStock) {
          const price =
            item.kind === 'shard_exchange'
              ? MARKET.shardExchangeGold
              : prices[item.kind];
          if (price == null) continue;
          this.db.run(
            'INSERT INTO market_stock (id, item_json, price, currency, valid_until, plan_id) VALUES (?, ?, ?, ?, ?, ?)',
            [`${plan.planId}-${item.id}`, JSON.stringify(item), price, 'gold', null, plan.planId],
          );
        }
      }
    });
  }

  /** Most recent plan regardless of status/date (for fallback generation). */
  latest(): { id: string; planJson: string } | undefined {
    const row = this.db.first<{ id: string; plan_json: string }>(
      'SELECT id, plan_json FROM plans ORDER BY created_at DESC LIMIT 1',
    );
    return row ? { id: row.id, planJson: row.plan_json } : undefined;
  }

  setStatus(planId: string, status: PlanStatus): void {
    this.db.run('UPDATE plans SET status = ? WHERE id = ?', [status, planId]);
  }

  get(planId: string): { id: string; status: string; planJson: string } | undefined {
    const row = this.db.first<{ id: string; status: string; plan_json: string }>(
      'SELECT id, status, plan_json FROM plans WHERE id = ?',
      [planId],
    );
    return row ? { id: row.id, status: row.status, planJson: row.plan_json } : undefined;
  }

  activeForDate(localDate: string): { id: string; planJson: string } | undefined {
    const rows = this.db.all<{ id: string; for_dates_json: string; plan_json: string }>(
      `SELECT id, for_dates_json, plan_json FROM plans WHERE status = 'active'`,
    );
    for (const row of rows) {
      const dates = JSON.parse(row.for_dates_json) as string[];
      if (dates.includes(localDate)) return { id: row.id, planJson: row.plan_json };
    }
    return undefined;
  }
}
