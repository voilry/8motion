package com.eightmotion.systemeyes

import android.app.AlarmManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** JS-facing system bridge. Reads report actual OS state; nothing fakes access. */
class SystemEyesModule : Module() {
  private val context get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("SystemEyes")
    Function("getModuleVersion") { 1 }

    // --- Watcher lifecycle -------------------------------------------------
    Function("startWatcher") {
      val store = StateStore(context)
      if (!store.readWatcherEnabled() || !UsageStatsReader(context).hasUsageAccess()) {
        return@Function false
      }
      val intent = Intent(context, WatcherService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      true
    }
    Function("stopWatcher") {
      context.stopService(Intent(context, WatcherService::class.java))
    }
    Function("setWatcherEnabled") { enabled: Boolean ->
      StateStore(context).writeAll { it.put("watcherEnabled", enabled) }
    }
    Function("showInterrupt") { json: String ->
      val o = JSONObject(json)
      val questId = o.optString("questId").takeIf { it.isNotBlank() }
      val title = o.optString("title").takeIf { it.isNotBlank() }
      val reward = o.optString("rewardLabel")
      val stake = o.optString("stakeLabel")
      Handler(Looper.getMainLooper()).post {
        InterruptPresenter.present(context, questId, title, reward, stake)
      }
    }

    // --- Rules & budget mirror ---------------------------------------------
    Function("syncRules") { json: String ->
      val arr = org.json.JSONArray(json)
      StateStore(context).writeAll { state -> state.put("rules", arr) }
      arr.length()
    }
    Function("syncBudgetMirror") { json: String ->
      val o = JSONObject(json)
      val mirror = com.eightmotion.systemeyes.core.BudgetMirror(
        date = o.optString("date"),
        interruptsFired = o.optInt("interruptsFired", 0),
        capPerDay = o.optInt("capPerDay", 2),
        cooldownUntilMs = o.optLong("cooldownUntilMs", 0L),
        quietStart = o.optString("quietStart", "22:00"),
        quietEnd = o.optString("quietEnd", "07:00"),
        overrideActive = o.optBoolean("overrideActive", false),
        extraBudget = o.optInt("extraBudget", 0),
        dayBoundaryHour = o.optInt("dayBoundaryHour", 4).coerceIn(0, 23),
      )
      StateStore(context).writeBudgetMirror(mirror)
    }
    Function("getBudgetMirror") {
      StateStore(context).readAll().optJSONObject("budgetMirror")?.toString()
    }
    Function("syncCategoryOverrides") { json: String ->
      StateStore(context).writeAll { it.put("categoryOverrides", JSONObject(json)) }
    }
    Function("syncInterruptCandidates") { json: String ->
      StateStore(context).writeAll { it.put("candidates", org.json.JSONArray(json)) }
    }
    Function("setOverlayEnabled") { enabled: Boolean ->
      StateStore(context).writeAll { it.put("overlayEnabled", enabled) }
    }

    // --- Events ------------------------------------------------------------
    Function("drainEvents") { EventsSink(StateStore(context)).drain() }
    Function("ackEvents") { EventsSink(StateStore(context)).ack() }
    Function("eventsFilePath") { StateStore(context).eventsFile().absolutePath }

    // --- Usage stats --------------------------------------------------------
    AsyncFunction("hasUsageAccess") { UsageStatsReader(context).hasUsageAccess() }
    Function("openUsageAccessSettings") {
      try {
        context.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } catch (_: Exception) {
        context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
    AsyncFunction("getTodayUsageDigest") Coroutine { ->
      val store = StateStore(context)
      val digest = UsageStatsReader(context).todayDigest(store.readOverrides())
      if (digest == null) null else mapOf(
        "screenMinutes" to digest.optDouble("screenMinutes"),
        "unlocks" to digest.optInt("unlocks"),
        "byCategory" to jsonNumbers(digest.optJSONObject("byCategory")),
      )
    }
    AsyncFunction("getUsageMinutes") Coroutine { windowMinutes: Int, categories: List<String> ->
      val store = StateStore(context)
      val all = UsageStatsReader(context).minutesByCategory(windowMinutes.toLong(), store.readOverrides())
      if (categories.isEmpty()) all else all.filterKeys { it in categories }
    }

    // --- Full-screen intent & overlay ---------------------------------------
    AsyncFunction("canUseFullScreenIntent") { InterruptPresenter.canUseFullScreenIntent(context) }
    Function("openFullScreenIntentSettings") {
      try {
        if (Build.VERSION.SDK_INT >= 34) {
          context.startActivity(
            Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
          )
        } else {
          openAppNotificationSettings()
        }
      } catch (_: Exception) {
        openAppNotificationSettings()
      }
    }
    AsyncFunction("canDrawOverlays") { InterruptPresenter.canDrawOverlays(context) }
    Function("openOverlaySettings") {
      try {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      } catch (_: Exception) {
        context.startActivity(
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      }
    }

    // --- Battery / exact alarms / OEM background start ----------------------
    AsyncFunction("isIgnoringBatteryOptimizations") {
      val pm = context.getSystemService(android.os.PowerManager::class.java)
      pm.isIgnoringBatteryOptimizations(context.packageName)
    }
    Function("openBatteryOptimizationSettings") {
      try {
        context.startActivity(
          Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      } catch (_: Exception) {
        context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
    AsyncFunction("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT < 31) true
      else context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
    }
    Function("openExactAlarmSettings") {
      try {
        if (Build.VERSION.SDK_INT >= 31) {
          context.startActivity(
            Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}"))
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
          )
        } else {
          context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
      } catch (_: Exception) {
        context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
    Function("openAutoStartSettings") {
      val manufacturer = Build.MANUFACTURER.lowercase()
      val intents = mutableListOf<Intent>()
      when {
        manufacturer.contains("xiaomi") || manufacturer.contains("redmi") ->
          intents += Intent().setComponent(android.content.ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"))
        manufacturer.contains("oppo") || manufacturer.contains("realme") ->
          intents += Intent().setComponent(android.content.ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"))
        manufacturer.contains("vivo") ->
          intents += Intent().setComponent(android.content.ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"))
        manufacturer.contains("huawei") || manufacturer.contains("honor") ->
          intents += Intent().setComponent(android.content.ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.operation.StartupItemsActivity"))
        manufacturer.contains("samsung") ->
          intents += Intent().setComponent(android.content.ComponentName("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"))
      }
      intents += Intent(Settings.ACTION_SETTINGS)
      var launched = false
      for (intent in intents) {
        try {
          context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          launched = true
          break
        } catch (_: Exception) { /* try the next known screen */ }
      }
      launched
    }
  }

  private fun jsonNumbers(objectValue: JSONObject?): Map<String, Double> {
    if (objectValue == null) return emptyMap()
    val out = HashMap<String, Double>()
    for (key in objectValue.keys()) out[key] = objectValue.optDouble(key)
    return out
  }

  private fun openAppNotificationSettings() {
    context.startActivity(
      Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    )
  }
}
