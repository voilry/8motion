package com.eightmotion.systemeyes.core

/**
 * Decides whether an armed watch rule should fire, given trailing category
 * usage and the current budget mirror. Missing or compound data under-fires.
 */
object RuleEngine {

  fun evaluateScroll(
    rules: List<WatchRule>,
    usageByCategory: Map<String, Double>,
    mirror: BudgetMirror,
    nowMs: Long,
    nowMinutesOfDay: Int,
  ): List<FireDecision> {
    val gate = BudgetGate.check(mirror, nowMs, nowMinutesOfDay)
    return rules.map { rule ->
      val start = rule.windowStart?.let(QuietHours::parseMinutes) ?: -1
      val end = rule.windowEnd?.let(QuietHours::parseMinutes) ?: -1
      val hasWindow = rule.windowStart != null && rule.windowEnd != null
      when {
        !rule.nativeEligible -> FireDecision.Skip(rule, "requires_js")
        rule.kind != "scroll_minutes_gte" -> FireDecision.Skip(rule, "unknown_kind")
        hasWindow && (start < 0 || end < 0) -> FireDecision.Skip(rule, "invalid_window")
        hasWindow && !QuietHours.contains(nowMinutesOfDay, start, end) ->
          FireDecision.Skip(rule, "outside_window")
        gate is GateResult.Blocked -> FireDecision.Skip(rule, gate.reason)
        else -> {
          // The caller queries usage for this rule's own trailing window.
          val minutes = rule.categories.sumOf { usageByCategory[it] ?: 0.0 }
          if (rule.minutes > 0 && minutes >= rule.minutes) FireDecision.Fire(rule)
          else FireDecision.Skip(rule, "under_threshold")
        }
      }
    }
  }
}
