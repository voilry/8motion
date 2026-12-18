package com.eightmotion.systemeyes

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.eightmotion.systemeyes.core.BudgetGate

/** Shared accept/decline plumbing: persist the outcome, silence the interrupt. */
object InterruptActions {
  const val EXTRA_QUEST_ID = "quest_id"
  const val EXTRA_ACTION = "action" // accepted | declined

  fun record(context: Context, questId: String?, action: String) {
    val app = context.applicationContext
    EventsSink(StateStore(app)).appendEvent(
      type = "interrupt_action",
      questId = questId,
      ruleId = null,
      action = action,
    )
    val store = StateStore(app)
    val now = System.currentTimeMillis()
    val boundary = store.readBudgetMirrorRaw().dayBoundaryHour
    val today = appDayFor(now, boundary)
    val mirror = store.readBudgetMirror(today)
    store.writeBudgetMirror(BudgetGate.recordOutcome(mirror, now, accepted = action == "accepted"))
    val mgr = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    mgr.cancel(WatcherService.INTERRUPT_NOTIFICATION_ID)
  }

  /** eightmotion://interrupt?questId=... resolves to app/interrupt.tsx. */
  fun routeIntent(context: Context, questId: String?): Intent? {
    val uri = Uri.Builder()
      .scheme("eightmotion")
      .authority("interrupt")
      .apply { if (questId != null) appendQueryParameter("questId", questId) }
      .build()
    return context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      action = Intent.ACTION_VIEW
      data = uri
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
  }

  private fun appDayFor(nowMs: Long, boundaryHour: Int): String {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = nowMs - boundaryHour.coerceIn(0, 23) * 3_600_000L
    return String.format(
      java.util.Locale.US,
      "%04d-%02d-%02d",
      cal.get(java.util.Calendar.YEAR),
      cal.get(java.util.Calendar.MONTH) + 1,
      cal.get(java.util.Calendar.DAY_OF_MONTH),
    )
  }
}

/** Notification action buttons land here (ACTION_ACCEPT / ACTION_DECLINE). */
class InterruptActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra(InterruptActions.EXTRA_ACTION) ?: return
    val questId = intent.getStringExtra(InterruptActions.EXTRA_QUEST_ID)
    InterruptActions.record(context, questId, action)
    if (action == "accepted") {
      InterruptActions.routeIntent(context, questId)?.let(context::startActivity)
    }
  }
}

/** Watcher restart after reboot (T8.12), only with both opt-in and OS access. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    val store = StateStore(context)
    if (!store.readWatcherEnabled() || !UsageStatsReader(context).hasUsageAccess()) return
    val start = Intent(context, WatcherService::class.java)
    try {
      if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
        context.startForegroundService(start)
      } else {
        context.startService(start)
      }
    } catch (_: Exception) {
      // Newer Android/OEM versions may defer background FGS starts. The next
      // app open performs the same guarded sync; never crash the boot receiver.
    }
  }
}
