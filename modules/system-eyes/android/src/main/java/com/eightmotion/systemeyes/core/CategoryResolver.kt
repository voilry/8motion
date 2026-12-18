package com.eightmotion.systemeyes.core

/**
 * Package -> coarse category. Categories mirror what the planner emits in
 * scroll rules ("social", "video", "chat", "news", "games", "shopping").
 * The table ships with sane defaults; the app can override individual
 * packages at runtime (settings.category_overrides), synced through
 * SystemEyes.syncCategoryOverrides.
 */
object CategoryResolver {
  const val OTHER = "other"

  private val DEFAULTS: Map<String, String> = mapOf(
    // Social
    "com.instagram.android" to "social",
    "com.zhiliaoapp.musically" to "social", // TikTok
    "com.ss.android.ugc.trill" to "social",
    "com.twitter.android" to "social",
    "com.facebook.katana" to "social",
    "com.reddit.frontpage" to "social",
    "com.snapchat.android" to "social",
    "com.pinterest" to "social",
    "com.linkedin.android" to "social",
    "com.bumble.app" to "social",
    "com.tinder" to "social",
    // Chat
    "org.telegram.messenger" to "chat",
    "com.whatsapp" to "chat",
    "com.discord" to "chat",
    "com.slack" to "chat",
    "com.microsoft.teams" to "chat",
    // Video
    "com.google.android.youtube" to "video",
    "com.netflix.mediaclient" to "video",
    "com.amazon.avod" to "video",
    "tv.twitch.android.app" to "video",
    // News
    "com.google.android.apps.magazines" to "news",
    "flipboard.app" to "news",
    "com.instapaper.android" to "news",
    // Games (broad strokes; most packages fall through to other)
    "com.supercell.clashroyale" to "games",
    "com.supercell.clashofclans" to "games",
    "com.activision.callofduty.shooter" to "games",
    "air.com.northernlightstudio.chaining" to "games",
    // Shopping
    "com.amazon.mShop.android.shopping" to "shopping",
    "com.einnovation.temu" to "shopping",
    "com.zhiliaoapp.musically.go" to "social",
  )

  fun categoryFor(packageName: String, overrides: Map<String, String>): String {
    overrides[packageName]?.let { return it }
    DEFAULTS[packageName]?.let { return it }
    // Heuristic fallbacks for OEM/viral variants not in the table.
    val p = packageName.lowercase()
    return when {
      p.contains("tiktok") || p.contains("musically") -> "social"
      p.contains("youtube") -> "video"
      p.contains("netflix") || p.contains("stream") -> "video"
      p.contains("news") || p.contains("newsbreak") -> "news"
      p.contains("shop") || p.contains("store") -> "shopping"
      p.contains("game") || p.contains("games") -> "games"
      p.contains("chat") || p.contains("messenger") -> "chat"
      else -> OTHER
    }
  }

  /** Package names we never surface in any digest (system UI, launchers). */
  fun isIgnored(packageName: String): Boolean {
    val p = packageName.lowercase()
    return p == "com.eightmotion.app" ||
      p.startsWith("com.android.systemui") ||
      p.startsWith("com.android.launcher") ||
      p.startsWith("com.google.android.apps.nexuslauncher") ||
      p.startsWith("com.android.settings") ||
      p.startsWith("com.sec.android.app.launcher")
  }
}
