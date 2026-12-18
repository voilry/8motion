package com.eightmotion.systemeyes.core

/** Quiet-hours arithmetic (wraps midnight) and the interrupt budget gate. */

object QuietHours {
  /** "HH:mm" -> minutes since midnight, or -1 on malformed input. */
  fun parseMinutes(hhmm: String): Int {
    val m = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$").matchEntire(hhmm) ?: return -1
    return m.groupValues[1].toInt() * 60 + m.groupValues[2].toInt()
  }

  fun contains(nowMinutes: Int, start: Int, end: Int): Boolean {
    if (start < 0 || end < 0) return false
    if (start == end) return false
    return if (start < end) nowMinutes >= start && nowMinutes < end
    else nowMinutes >= start || nowMinutes < end
  }
}

sealed interface GateResult {
  object Allow : GateResult
  data class Blocked(val reason: String) : GateResult
}

object BudgetGate {
  const val COOLDOWN_MINUTES_AFTER_FIRE = 45L
  const val COOLDOWN_MINUTES_AFTER_ACCEPT = 45L
  const val COOLDOWN_MINUTES_AFTER_DECLINE = 90L

  fun check(mirror: BudgetMirror, nowMs: Long, nowMinutes: Int): GateResult {
    if (mirror.overrideActive) return GateResult.Blocked("override")
    val start = QuietHours.parseMinutes(mirror.quietStart)
    val end = QuietHours.parseMinutes(mirror.quietEnd)
    if (QuietHours.contains(nowMinutes, start, end)) return GateResult.Blocked("quiet_hours")
    if (nowMs < mirror.cooldownUntilMs) return GateResult.Blocked("cooldown")
    if (mirror.interruptsFired >= mirror.capTotal) return GateResult.Blocked("cap_reached")
    return GateResult.Allow
  }

  /** Cooldown starts on either outcome; declining holds it for 90 minutes. */
  fun recordOutcome(mirror: BudgetMirror, nowMs: Long, accepted: Boolean): BudgetMirror =
    mirror.copy(
      cooldownUntilMs = nowMs + (
        if (accepted) COOLDOWN_MINUTES_AFTER_ACCEPT else COOLDOWN_MINUTES_AFTER_DECLINE
      ) * 60_000L,
    )

  /** Returns the mirror after a fire is recorded. Pure. */
  fun recordFire(mirror: BudgetMirror, nowMs: Long): BudgetMirror =
    mirror.copy(
      interruptsFired = mirror.interruptsFired + 1,
      cooldownUntilMs = nowMs + COOLDOWN_MINUTES_AFTER_FIRE * 60_000L,
    )
}
