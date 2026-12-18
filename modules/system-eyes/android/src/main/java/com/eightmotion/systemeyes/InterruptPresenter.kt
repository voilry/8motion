package com.eightmotion.systemeyes

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.provider.Settings
import android.view.WindowManager

/** Overlay when explicitly enabled → full-screen intent → heads-up notification. */
object InterruptPresenter {

  fun present(
    context: Context,
    questId: String?,
    title: String?,
    rewardLabel: String = "",
    stakeLabel: String = "",
  ) {
    val app = context.applicationContext
    val displayTitle = title?.takeIf { it.isNotBlank() } ?: "A door opens"

    if (overlayEnabled(app) && canDrawOverlays(app)) {
      if (showOverlay(app, questId, displayTitle, rewardLabel, stakeLabel)) return
      // Permission revocation/window failure falls through without losing the quest.
    }
    notify(
      app,
      questId,
      displayTitle,
      rewardLabel,
      stakeLabel,
      fullScreen = canUseFullScreenIntent(app),
    )
  }

  fun canUseFullScreenIntent(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 34) return true
    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    return mgr.canUseFullScreenIntent()
  }

  fun canDrawOverlays(context: Context): Boolean =
    try { Settings.canDrawOverlays(context) } catch (_: Exception) { false }

  private fun overlayEnabled(context: Context): Boolean =
    StateStore(context).readOverlayEnabled()

  private fun showOverlay(
    context: Context,
    questId: String?,
    title: String,
    rewardLabel: String,
    stakeLabel: String,
  ): Boolean {
    return try {
      // Replace an older takeover rather than stacking native windows.
      removeOverlay(context)
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      val view = InterruptUi.build(
        context,
        title,
        "The System noticed the scroll.",
        rewardLabel,
        stakeLabel,
        onAccept = {
          InterruptActions.record(context, questId, "accepted")
          removeOverlay(context)
          InterruptActions.routeIntent(context, questId)?.let { route -> context.startActivity(route) }
        },
        onDecline = {
          InterruptActions.record(context, questId, "declined")
          removeOverlay(context)
        },
      )
      val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_DIM_BEHIND,
        PixelFormat.TRANSLUCENT,
      ).apply {
        gravity = android.view.Gravity.CENTER
        dimAmount = 0.6f
      }
      activeOverlay = view
      wm.addView(view, params)
      true
    } catch (_: Exception) {
      activeOverlay = null
      false
    }
  }

  @Volatile
  private var activeOverlay: android.view.View? = null

  private fun removeOverlay(context: Context) {
    val view = activeOverlay ?: return
    try {
      (context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(view)
    } catch (_: Exception) {
    }
    activeOverlay = null
  }

  private fun notify(
    context: Context,
    questId: String?,
    title: String,
    rewardLabel: String,
    stakeLabel: String,
    fullScreen: Boolean,
  ) {
    val accept = Intent(context, InterruptActionReceiver::class.java)
      .putExtra(InterruptActions.EXTRA_QUEST_ID, questId)
      .putExtra(InterruptActions.EXTRA_ACTION, "accepted")
    val decline = Intent(context, InterruptActionReceiver::class.java)
      .putExtra(InterruptActions.EXTRA_QUEST_ID, questId)
      .putExtra(InterruptActions.EXTRA_ACTION, "declined")
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val acceptPi = PendingIntent.getBroadcast(context, 1, accept, flags)
    val declinePi = PendingIntent.getBroadcast(context, 2, decline, flags)

    val consequence = listOf(rewardLabel, stakeLabel).filter { it.isNotBlank() }.joinToString(" · ")
    val builder = Notification.Builder(context, WatcherService.CHANNEL_INTERRUPT)
      .setSmallIcon(android.R.drawable.ic_dialog_alert)
      .setContentTitle("The System")
      .setContentText(if (consequence.isBlank()) title else "$title — $consequence")
      .setCategory(Notification.CATEGORY_REMINDER)
      .setPriority(Notification.PRIORITY_HIGH)
      .setAutoCancel(true)
      .addAction(android.R.drawable.ic_media_play, "Accept", acceptPi)
      .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Not now", declinePi)

    InterruptActions.routeIntent(context, questId)?.let { route ->
      builder.setContentIntent(PendingIntent.getActivity(context, 4, route, flags))
    }
    if (fullScreen) {
      val route = InterruptActions.routeIntent(context, questId)
      val fs = route ?: Intent(context, InterruptActivity::class.java)
        .putExtra(InterruptActivity.EXTRA_QUEST_ID, questId)
        .putExtra(InterruptActivity.EXTRA_TITLE, title)
        .putExtra(InterruptActivity.EXTRA_REWARD, rewardLabel)
        .putExtra(InterruptActivity.EXTRA_STAKE, stakeLabel)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      builder.setFullScreenIntent(PendingIntent.getActivity(context, 3, fs, flags), true)
    }

    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    mgr.notify(WatcherService.INTERRUPT_NOTIFICATION_ID, builder.build())
  }
}
