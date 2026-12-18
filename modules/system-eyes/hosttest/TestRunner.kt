package com.eightmotion.systemeyes.core

/**
 * Host-runnable checks for the pure decision logic. No Android runtime.
 *
 *   kotlinc core sources plus this file with -include-runtime, then run the jar.
 *   See modules/system-eyes/README.md for the exact commands.
 *
 * Exits non-zero on the first failed expectation, printing every failure.
 */

object Check {
  private var failures = 0
  fun eq(actual: Any?, expected: Any?, label: String) {
    if (actual == expected) println("ok   $label")
    else { println("FAIL $label — expected=$expected actual=$actual"); failures++ }
  }
  fun truthy(cond: Boolean, label: String) = eq(cond, true, label)
  fun reportAndExit() {
    if (failures > 0) { println("\n$failures failing check(s)"); kotlin.system.exitProcess(1) }
    println("\nall host checks green")
  }
}

fun main() {
  // --- Quiet hours wrap midnight ---
  Check.truthy(QuietHours.contains(23 * 60 + 30, QuietHours.parseMinutes("22:00"), QuietHours.parseMinutes("07:00")), "23:30 inside 22:00-07:00 quiet")
  Check.truthy(QuietHours.contains(3 * 60 + 0, QuietHours.parseMinutes("22:00"), QuietHours.parseMinutes("07:00")), "03:00 inside 22:00-07:00 quiet")
  Check.truthy(!QuietHours.contains(12 * 60, QuietHours.parseMinutes("22:00"), QuietHours.parseMinutes("07:00")), "noon outside quiet hours")
  Check.truthy(!QuietHours.contains(7 * 60, QuietHours.parseMinutes("22:00"), QuietHours.parseMinutes("07:00")), "07:00 boundary is out of quiet")
  Check.eq(QuietHours.parseMinutes("25:99"), -1, "malformed time rejected")

  // --- Category resolver ---
  val overrides = mapOf("org.telegram.messenger" to "work")
  Check.eq(CategoryResolver.categoryFor("com.instagram.android", emptyMap()), "social", "instagram maps to social")
  Check.eq(CategoryResolver.categoryFor("org.telegram.messenger", overrides), "work", "user override wins")
  Check.eq(CategoryResolver.categoryFor("com.totallyunknown.app", emptyMap()), "other", "unknown maps to other")
  Check.eq(CategoryResolver.categoryFor("com.unknown.games", emptyMap()), "games", "heuristic picks games")
  Check.truthy(CategoryResolver.isIgnored("com.eightmotion.app"), "own app ignored")
  Check.truthy(!CategoryResolver.isIgnored("com.instagram.android"), "instagram not ignored")

  // --- Budget gate ---
  val base = BudgetMirror.DEFAULT
  Check.eq(BudgetGate.check(base.copy(date = "2026-12-17"), 1_800_000_000_000L, 12 * 60), GateResult.Allow, "default budget allows")
  Check.eq(BudgetGate.check(base.copy(overrideActive = true), 1L, 12 * 60), GateResult.Blocked("override"), "override blocks")
  Check.eq(BudgetGate.check(base.copy(interruptsFired = 2), 1L, 12 * 60), GateResult.Blocked("cap_reached"), "daily cap blocks")
  Check.eq(BudgetGate.check(base.copy(interruptsFired = 3, extraBudget = 1), 1L, 12 * 60), GateResult.Blocked("cap_reached"), "extra budget still capped")
  Check.eq(BudgetGate.check(base.copy(interruptsFired = 2, extraBudget = 1), 1L, 12 * 60), GateResult.Allow, "cooldown lift adds one slot")
  Check.eq(BudgetGate.check(base.copy(cooldownUntilMs = Long.MAX_VALUE), 1L, 12 * 60), GateResult.Blocked("cooldown"), "cooldown blocks")
  Check.eq(BudgetGate.check(base, 1L, 23 * 60), GateResult.Blocked("quiet_hours"), "quiet hours block")

  val fired = BudgetGate.recordFire(base, 1_800_000_000_000L)
  Check.eq(fired.interruptsFired, 1, "fire increments counter")
  Check.eq(fired.cooldownUntilMs, 1_800_000_000_000L + 45 * 60_000L, "fire sets 45m cooldown")
  Check.eq(
    BudgetGate.recordOutcome(base, 1_800_000_000_000L, accepted = false).cooldownUntilMs,
    1_800_000_000_000L + 90 * 60_000L,
    "decline sets 90m cooldown",
  )
  Check.eq(
    BudgetGate.recordOutcome(base, 1_800_000_000_000L, accepted = true).cooldownUntilMs,
    1_800_000_000_000L + 45 * 60_000L,
    "accept sets 45m cooldown",
  )

  // --- Rule engine ---
  val rule = WatchRule(id = "w1", refId = "quest-1", kind = "scroll_minutes_gte", minutes = 20, windowMin = 30, categories = listOf("social", "video"))
  // Under threshold -> skip
  Check.eq(
    RuleEngine.evaluateScroll(listOf(rule), mapOf("social" to 10.0), base, 1L, 12 * 60).first(),
    FireDecision.Skip(rule, "under_threshold"),
    "under threshold does not fire",
  )
  // Threshold met across categories -> fire
  Check.eq(
    RuleEngine.evaluateScroll(listOf(rule), mapOf("social" to 12.0, "video" to 9.0), base, 1L, 12 * 60).first(),
    FireDecision.Fire(rule),
    "threshold met across categories fires",
  )
  // Budget blocks the fire
  Check.eq(
    RuleEngine.evaluateScroll(listOf(rule), mapOf("social" to 50.0), base.copy(interruptsFired = 2), 1L, 12 * 60).first(),
    FireDecision.Skip(rule, "cap_reached"),
    "cap blocks the fire even when threshold met",
  )
  // Unknown kinds never fire
  val weird = rule.copy(kind = "taps_gte")
  Check.eq(
    RuleEngine.evaluateScroll(listOf(weird), mapOf("social" to 50.0), base, 1L, 12 * 60).first(),
    FireDecision.Skip(weird, "unknown_kind"),
    "unknown rule kinds never fire",
  )

  // Compound conditions are never partially evaluated by native code.
  val compound = rule.copy(nativeEligible = false)
  Check.eq(
    RuleEngine.evaluateScroll(listOf(compound), mapOf("social" to 50.0), base, 1L, 12 * 60).first(),
    FireDecision.Skip(compound, "requires_js"),
    "compound condition fails closed",
  )
  // Authored wall-clock windows are honored before the budget check.
  val windowed = rule.copy(windowStart = "18:00", windowEnd = "23:00")
  Check.eq(
    RuleEngine.evaluateScroll(listOf(windowed), mapOf("social" to 50.0), base, 1L, 12 * 60).first(),
    FireDecision.Skip(windowed, "outside_window"),
    "event window blocks noon fire",
  )
  Check.eq(
    RuleEngine.evaluateScroll(listOf(windowed), mapOf("social" to 50.0), base, 1L, 20 * 60).first(),
    FireDecision.Fire(windowed),
    "event window allows evening fire",
  )

  Check.reportAndExit()
}
