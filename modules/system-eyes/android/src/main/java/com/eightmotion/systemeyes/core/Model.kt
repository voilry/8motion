package com.eightmotion.systemeyes.core

/** Typed contracts shared by the watcher and the JS bridge. No android.* imports in this package. */

data class WatchRule(
  val id: String,
  val refId: String,
  val kind: String,
  val minutes: Int,
  val windowMin: Int,
  val categories: List<String>,
  val nativeEligible: Boolean = true,
  val windowStart: String? = null,
  val windowEnd: String? = null,
)

data class BudgetMirror(
  val date: String,          // YYYY-MM-DD, local
  val interruptsFired: Int,
  val capPerDay: Int,
  val cooldownUntilMs: Long,
  val quietStart: String,    // HH:mm
  val quietEnd: String,      // HH:mm
  val overrideActive: Boolean,
  val extraBudget: Int,
  val dayBoundaryHour: Int = 4,
) {
  val capTotal: Int get() = capPerDay + extraBudget

  companion object {
    val DEFAULT = BudgetMirror(
      date = "",
      interruptsFired = 0,
      capPerDay = 2,
      cooldownUntilMs = 0L,
      quietStart = "22:00",
      quietEnd = "07:00",
      overrideActive = false,
      extraBudget = 0,
      dayBoundaryHour = 4,
    )
  }
}

sealed interface FireDecision {
  data class Fire(val rule: WatchRule) : FireDecision
  data class Skip(val rule: WatchRule, val reason: String) : FireDecision
}

/** One line in events.jsonl. Serialized by the android layer. */
data class WatchEvent(
  val type: String, // watch_fired | interrupt_action
  val ruleId: String?,
  val questId: String?,
  val action: String?, // accepted | declined
  val at: Long,
)
