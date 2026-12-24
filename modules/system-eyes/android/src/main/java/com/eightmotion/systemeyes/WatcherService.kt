package com.eightmotion.systemeyes

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import com.eightmotion.systemeyes.core.BudgetGate
import com.eightmotion.systemeyes.core.FireDecision
import com.eightmotion.systemeyes.core.RuleEngine

/** Once-a-minute foreground watcher. Reads no JavaScript state at fire time. */
class WatcherService : Service() {

  companion object {
    const val CHANNEL_WATCHER = "system_watch"
    const val CHANNEL_INTERRUPT = "system_interrupt"
    const val WATCHER_NOTIFICATION_ID = 42
    const val INTERRUPT_NOTIFICATION_ID = 4711
    const val TICK_MS = 60_000L
    const val ACTION_START = "com.eightmotion.systemeyes.WATCHER_START"
    const val ACTION_STOP = "com.eightmotion.systemeyes.WATCHER_STOP"
  }

  private val handler = Handler(Looper.getMainLooper())
  private lateinit var store: StateStore
  private lateinit var usage: UsageStatsReader
  private lateinit var sink: EventsSink

  private val tick = object : Runnable {
    override fun run() {
      try {
        evaluate()
      } catch (_: Exception) {
        // Permission/OEM failures must not crash the process; retry next minute.
      }
      handler.postDelayed(this, TICK_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    store = StateStore(applicationContext)
    usage = UsageStatsReader(applicationContext)
    sink = EventsSink(store)
    ensureChannels()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      handler.removeCallbacks(tick)
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }
    startForeground(WATCHER_NOTIFICATION_ID, watcherNotification())
    if (!store.readWatcherEnabled() || !usage.hasUsageAccess()) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }
    handler.removeCallbacks(tick)
    handler.post(tick)
    return START_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    handler.removeCallbacks(tick)
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }

  private fun evaluate() {
    if (!store.readWatcherEnabled() || !usage.hasUsageAccess()) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return
    }
    val rawMirror = store.readBudgetMirrorRaw()
    val now = System.currentTimeMillis()
    val today = stateDate(now, rawMirror.dayBoundaryHour)
    val fired = store.readFiredRuleIds(today)
    val rules = store.readRules().filter { it.nativeEligible && it.id !in fired }
    if (rules.isEmpty()) return

    val overrides = store.readOverrides()
    val usageByWindow = HashMap<Int, Map<String, Double>>()
    for (rule in rules) {
      if (!usageByWindow.containsKey(rule.windowMin)) {
        usageByWindow[rule.windowMin] = usage.minutesByCategory(rule.windowMin.toLong(), overrides)
      }
    }
    val mirror = store.readBudgetMirror(today)
    val nowMinutes = localMinutes(now)
    val decisions = rules.flatMap { rule ->
      RuleEngine.evaluateScroll(
        listOf(rule),
        usageByWindow[rule.windowMin] ?: emptyMap(),
        mirror,
        now,
        nowMinutes,
      )
    }
    val fire = decisions.filterIsInstance<FireDecision.Fire>().firstOrNull() ?: return

    // Persist before presenting: a process death cannot deliver the same rule
    // repeatedly. Replay of the event line itself is idempotent in JS.
    store.markRuleFired(fire.rule.id, today)
    val candidate = store.readCandidates().firstOrNull { it.refId == fire.rule.refId }
    if (candidate != null) {
      store.writeBudgetMirror(BudgetGate.recordFire(mirror, now))
    }
    sink.appendEvent(
      type = "watch_fired",
      questId = candidate?.questId,
      ruleId = fire.rule.id,
      action = null,
    )
    if (candidate != null) {
      InterruptPresenter.present(
        this,
        candidate.questId,
        candidate.title,
        candidate.rewardLabel,
        candidate.stakeLabel,
      )
    }
  }

  private fun localMinutes(nowMs: Long): Int {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = nowMs
    return cal.get(java.util.Calendar.HOUR_OF_DAY) * 60 + cal.get(java.util.Calendar.MINUTE)
  }

  private fun stateDate(nowMs: Long, boundaryHour: Int): String {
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

  private fun watcherNotification(): Notification {
    return Notification.Builder(this, CHANNEL_WATCHER)
      .setSmallIcon(android.R.drawable.ic_menu_view)
      .setContentTitle("The System")
      .setContentText("Watching for scroll time")
      .setOngoing(true)
      .setShowWhen(false)
      .setPriority(Notification.PRIORITY_MIN)
      .build()
  }

  private fun ensureChannels() {
    val mgr = getSystemService(NotificationManager::class.java)
    val watcher = NotificationChannel(
      CHANNEL_WATCHER,
      "The System watcher",
      NotificationManager.IMPORTANCE_MIN,
    ).apply { setShowBadge(false) }
    val interrupt = NotificationChannel(
      CHANNEL_INTERRUPT,
      "The System interrupts",
      NotificationManager.IMPORTANCE_HIGH,
    ).apply {
      description = "Raised when a scroll threshold is crossed"
      enableVibration(true)
    }
    mgr.createNotificationChannel(watcher)
    mgr.createNotificationChannel(interrupt)
  }
}
