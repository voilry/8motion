package com.eightmotion.systemeyes

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/** Native mirror of design.md 15.4, shared by overlay and fallback activity. */
object InterruptUi {
  const val SPACE = "#100D0C"
  const val SURFACE_2 = "#262120"
  const val INK = "#F1EBDD"
  const val QUIET = "#B0A79A"
  const val EMBER = "#F5A524"
  const val CLAY = "#E8684A"
  const val ON_EMBER = "#14110F"

  fun build(
    context: Context,
    title: String,
    systemLine: String,
    rewardLabel: String,
    stakeLabel: String,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
  ): FrameLayout {
    val root = FrameLayout(context).apply {
      setBackgroundColor(Color.parseColor(SPACE))
      setPadding(dp(context, 28), dp(context, 40), dp(context, 28), dp(context, 40))
    }
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
    }
    root.addView(
      column,
      FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER),
    )

    column.addView(
      textView(context, systemLine, 26f, INK, bold = true, display = true),
      LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT),
    )
    column.addView(
      textView(context, title, 18f, QUIET),
      LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 18)
      },
    )

    val accept = textView(context, "Accept", 17f, ON_EMBER, bold = true).apply {
      gravity = Gravity.CENTER
      background = rounded(EMBER, dp(context, 999).toFloat())
      setPadding(dp(context, 20), dp(context, 16), dp(context, 20), dp(context, 16))
      isClickable = true
      contentDescription = "Accept the quest"
      setOnClickListener { onAccept() }
    }
    column.addView(
      accept,
      LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 36)
      },
    )
    if (rewardLabel.isNotBlank()) {
      column.addView(
        textView(context, rewardLabel, 13f, EMBER, bold = true),
        LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(context, 8)
        },
      )
    }

    val decline = textView(context, "Decline", 16f, INK).apply {
      gravity = Gravity.CENTER
      background = rounded(SURFACE_2, dp(context, 999).toFloat())
      setPadding(dp(context, 20), dp(context, 14), dp(context, 20), dp(context, 14))
      isClickable = true
      contentDescription = "Decline the quest"
      setOnClickListener { onDecline() }
    }
    column.addView(
      decline,
      LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 16)
      },
    )
    if (stakeLabel.isNotBlank()) {
      column.addView(
        textView(context, stakeLabel, 13f, CLAY, bold = true),
        LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(context, 8)
        },
      )
    }
    return root
  }

  private fun textView(
    context: Context,
    text: String,
    sizeSp: Float,
    color: String,
    bold: Boolean = false,
    display: Boolean = false,
  ): TextView = TextView(context).apply {
    this.text = text
    textSize = sizeSp
    setTextColor(Color.parseColor(color))
    typeface = try {
      context.resources.getFont(
        when {
          display -> R.font.bricolage_grotesque_bold
          bold -> R.font.figtree_semibold
          else -> R.font.figtree_regular
        },
      )
    } catch (_: Exception) {
      android.graphics.Typeface.DEFAULT
    }
    gravity = Gravity.CENTER
  }

  private fun rounded(color: String, radius: Float): GradientDrawable =
    GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      setColor(Color.parseColor(color))
      cornerRadius = radius
    }

  private fun dp(context: Context, value: Int): Int =
    (value * context.resources.displayMetrics.density).toInt()
}

/** Last-resort full-screen host if the app's launch intent cannot be resolved. */
class InterruptActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val questId = intent?.getStringExtra(EXTRA_QUEST_ID)
    setContentView(
      InterruptUi.build(
        this,
        intent?.getStringExtra(EXTRA_TITLE) ?: "Something needs you",
        "The System noticed the scroll.",
        intent?.getStringExtra(EXTRA_REWARD).orEmpty(),
        intent?.getStringExtra(EXTRA_STAKE).orEmpty(),
        onAccept = {
          InterruptActions.record(this, questId, "accepted")
          finish()
          InterruptActions.routeIntent(this, questId)?.let { route -> startActivity(route) }
        },
        onDecline = {
          InterruptActions.record(this, questId, "declined")
          finish()
        },
      ),
    )
  }

  companion object {
    const val EXTRA_QUEST_ID = "quest_id"
    const val EXTRA_TITLE = "quest_title"
    const val EXTRA_REWARD = "quest_reward"
    const val EXTRA_STAKE = "quest_stake"
  }
}
