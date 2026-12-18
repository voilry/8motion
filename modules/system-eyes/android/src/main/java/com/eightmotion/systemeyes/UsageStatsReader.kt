package com.eightmotion.systemeyes

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.Process
import com.eightmotion.systemeyes.core.CategoryResolver
import org.json.JSONObject

/** Thin wrapper over UsageStatsManager. Never returns package names to callers. */
class UsageStatsReader(private val context: Context) {

  fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  /**
   * Minutes per category over the trailing [windowMinutes].
   * Returns empty map when permission is missing or no stats exist.
   */
  fun minutesByCategory(windowMinutes: Long, overrides: Map<String, String>): Map<String, Double> {
    if (!hasUsageAccess()) return emptyMap()
    val end = System.currentTimeMillis()
    val start = end - windowMinutes * 60_000L
    val mgr = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val stats = mgr.queryUsageStats(UsageStatsManager.INTERVAL_BEST_EFFORT, start, end) ?: return emptyMap()
    val totals = HashMap<String, Double>()
    for (s in stats) {
      val pkg = s.packageName ?: continue
      if (CategoryResolver.isIgnored(pkg)) continue
      val minutes = s.totalTimeInForeground / 60_000.0
      if (minutes <= 0.0) continue
      val category = CategoryResolver.categoryFor(pkg, overrides)
      totals[category] = (totals[category] ?: 0.0) + minutes
    }
    return totals
  }

  /** Screen-on minutes + unlocks + per-category minutes for the local day. */
  fun todayDigest(overrides: Map<String, String>): JSONObject? {
    if (!hasUsageAccess()) return null
    val now = System.currentTimeMillis()
    val startOfDay = startOfLocalDay(now)
    val mgr = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val stats = mgr.queryUsageStats(UsageStatsManager.INTERVAL_BEST_EFFORT, startOfDay, now)
      ?: return null
    var screenMinutes = 0.0
    val byCategory = HashMap<String, Double>()
    for (s in stats) {
      val pkg = s.packageName ?: continue
      if (CategoryResolver.isIgnored(pkg)) continue
      val minutes = s.totalTimeInForeground / 60_000.0
      if (minutes <= 0.0) continue
      screenMinutes += minutes
      val category = CategoryResolver.categoryFor(pkg, overrides)
      byCategory[category] = (byCategory[category] ?: 0.0) + minutes
    }
    return JSONObject()
      .put("screenMinutes", Math.round(screenMinutes * 10.0) / 10.0)
      .put("unlocks", countUnlocks(mgr, startOfDay, now))
      .put("byCategory", JSONObject().apply { byCategory.forEach { (k, v) -> put(k, Math.round(v * 10.0) / 10.0) } })
  }

  private fun countUnlocks(mgr: UsageStatsManager, start: Long, end: Long): Int {
    return try {
      val events = mgr.queryEvents(start, end) ?: return 0
      var count = 0
      val event = android.app.usage.UsageEvents.Event()
      while (events.hasNextEvent()) {
        events.getNextEvent(event)
        if (event.eventType == android.app.usage.UsageEvents.Event.KEYGUARD_HIDDEN) count += 1
      }
      count
    } catch (_: SecurityException) {
      0
    }
  }

  private fun startOfLocalDay(nowMs: Long): Long {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = nowMs
    cal.set(java.util.Calendar.HOUR_OF_DAY, 0)
    cal.set(java.util.Calendar.MINUTE, 0)
    cal.set(java.util.Calendar.SECOND, 0)
    cal.set(java.util.Calendar.MILLISECOND, 0)
    return cal.timeInMillis
  }
}
