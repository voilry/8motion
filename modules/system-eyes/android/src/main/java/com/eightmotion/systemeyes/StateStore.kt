package com.eightmotion.systemeyes

import android.content.Context
import com.eightmotion.systemeyes.core.BudgetMirror
import com.eightmotion.systemeyes.core.WatchRule
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

data class InterruptCandidate(
  val refId: String,
  val questId: String,
  val title: String,
  val rewardLabel: String,
  val stakeLabel: String,
)

/** Atomic JSON state shared by the JS bridge, service and boot receiver. */
class StateStore(context: Context) {
  private val dir: File = File(context.filesDir, "system-eyes").apply { mkdirs() }
  private val file = File(dir, "state.json")

  @Synchronized
  fun readAll(): JSONObject =
    try {
      if (file.exists()) JSONObject(file.readText()) else JSONObject()
    } catch (_: Exception) {
      JSONObject()
    }

  @Synchronized
  fun writeAll(mutate: (JSONObject) -> Unit) {
    val current = readAll()
    mutate(current)
    val tmp = File(dir, "state.json.tmp")
    FileOutputStream(tmp).use {
      it.write(current.toString().toByteArray(Charsets.UTF_8))
      it.fd.sync()
    }
    if (!tmp.renameTo(file)) {
      tmp.copyTo(file, overwrite = true)
      tmp.delete()
    }
  }

  fun readRules(): List<WatchRule> {
    val arr = readAll().optJSONArray("rules") ?: return emptyList()
    val out = ArrayList<WatchRule>(arr.length())
    for (i in 0 until arr.length()) {
      val o = arr.optJSONObject(i) ?: continue
      val params = o.optJSONObject("params") ?: continue
      val categories = params.optJSONArray("categories") ?: JSONArray()
      val catList = (0 until categories.length()).map { categories.optString(it) }
        .filter { it.isNotBlank() }
      val minutes = params.optInt("minutes", 0)
      val windowMin = params.optInt("windowMin", 0)
      if (o.optString("id").isBlank() || minutes <= 0 || windowMin <= 0 || catList.isEmpty()) continue
      val window = o.optJSONObject("window")
      out += WatchRule(
        id = o.optString("id"),
        refId = o.optString("refId"),
        kind = o.optString("kind"),
        minutes = minutes,
        windowMin = windowMin,
        categories = catList,
        // Missing flags from an older state file fail closed.
        nativeEligible = o.optBoolean("nativeEligible", false),
        windowStart = window?.optString("start")?.takeIf { it.isNotBlank() },
        windowEnd = window?.optString("end")?.takeIf { it.isNotBlank() },
      )
    }
    return out
  }

  fun readBudgetMirrorRaw(): BudgetMirror {
    val o = readAll().optJSONObject("budgetMirror") ?: return BudgetMirror.DEFAULT
    return BudgetMirror(
      date = o.optString("date", ""),
      interruptsFired = o.optInt("interruptsFired", 0),
      capPerDay = o.optInt("capPerDay", BudgetMirror.DEFAULT.capPerDay),
      cooldownUntilMs = o.optLong("cooldownUntilMs", 0L),
      quietStart = o.optString("quietStart", "22:00"),
      quietEnd = o.optString("quietEnd", "07:00"),
      overrideActive = o.optBoolean("overrideActive", false),
      extraBudget = o.optInt("extraBudget", 0),
      dayBoundaryHour = o.optInt("dayBoundaryHour", 4).coerceIn(0, 23),
    )
  }

  fun readBudgetMirror(todayLocal: String): BudgetMirror {
    val mirror = readBudgetMirrorRaw()
    return if (mirror.date == todayLocal) mirror
    else mirror.copy(date = todayLocal, interruptsFired = 0, extraBudget = 0, cooldownUntilMs = 0L)
  }

  fun writeBudgetMirror(mirror: BudgetMirror) {
    writeAll { state ->
      state.put(
        "budgetMirror",
        JSONObject()
          .put("date", mirror.date)
          .put("interruptsFired", mirror.interruptsFired)
          .put("capPerDay", mirror.capPerDay)
          .put("cooldownUntilMs", mirror.cooldownUntilMs)
          .put("quietStart", mirror.quietStart)
          .put("quietEnd", mirror.quietEnd)
          .put("overrideActive", mirror.overrideActive)
          .put("extraBudget", mirror.extraBudget)
          .put("dayBoundaryHour", mirror.dayBoundaryHour),
      )
    }
  }

  fun readOverrides(): Map<String, String> {
    val o = readAll().optJSONObject("categoryOverrides") ?: return emptyMap()
    val out = HashMap<String, String>()
    for (key in o.keys()) out[key] = o.optString(key)
    return out
  }

  /** The fired rule selects its own quest, never merely the first candidate. */
  fun readCandidates(): List<InterruptCandidate> {
    val arr = readAll().optJSONArray("candidates") ?: return emptyList()
    val out = ArrayList<InterruptCandidate>(arr.length())
    for (i in 0 until arr.length()) {
      val o = arr.optJSONObject(i) ?: continue
      val candidate = InterruptCandidate(
        refId = o.optString("refId"),
        questId = o.optString("questId"),
        title = o.optString("title"),
        rewardLabel = o.optString("rewardLabel"),
        stakeLabel = o.optString("stakeLabel"),
      )
      if (candidate.refId.isNotEmpty() && candidate.questId.isNotEmpty() && candidate.title.isNotEmpty()) {
        out += candidate
      }
    }
    return out
  }

  fun readFiredRuleIds(todayLocal: String): Set<String> {
    val o = readAll().optJSONObject("firedRules") ?: return emptySet()
    if (o.optString("date") != todayLocal) return emptySet()
    val ids = o.optJSONArray("ids") ?: return emptySet()
    return (0 until ids.length()).map { ids.optString(it) }.filter { it.isNotBlank() }.toSet()
  }

  fun markRuleFired(ruleId: String, todayLocal: String) {
    writeAll { state ->
      val ids = (readFiredRuleIds(todayLocal) + ruleId).toList().sorted()
      state.put("firedRules", JSONObject().put("date", todayLocal).put("ids", JSONArray(ids)))
    }
  }

  fun readOverlayEnabled(): Boolean = readAll().optBoolean("overlayEnabled", false)
  fun readWatcherEnabled(): Boolean = readAll().optBoolean("watcherEnabled", false)

  fun eventsFile(): File = File(dir, "events.jsonl")
  fun drainingEventsFile(): File = File(dir, "events.jsonl.draining")
}
