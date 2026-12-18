package com.eightmotion.systemeyes

import org.json.JSONObject
import java.io.FileOutputStream

/**
 * Append-only JSONL sink with two-phase drain. `drain()` moves the live file
 * aside but retains it; JS calls `ack()` only after SQLite reconciliation.
 * An unacknowledged file is returned again on the next drain.
 */
class EventsSink(private val store: StateStore) {
  companion object {
    private val FILE_LOCK = Any()
  }

  fun appendEvent(type: String, questId: String?, ruleId: String?, action: String?) {
    val line = JSONObject()
      .put("type", type)
      .apply {
        if (questId != null) put("questId", questId)
        if (ruleId != null) put("ruleId", ruleId)
        if (action != null) put("action", action)
      }
      .put("at", System.currentTimeMillis())
      .toString()
    synchronized(FILE_LOCK) {
      val file = store.eventsFile()
      file.parentFile?.mkdirs()
      FileOutputStream(file, true).use { out ->
        out.write((line + "\n").toByteArray(Charsets.UTF_8))
        out.fd.sync()
      }
    }
  }

  /** Returns the unacknowledged batch first, or moves the live file aside. */
  fun drain(): String = synchronized(FILE_LOCK) {
    val draining = store.drainingEventsFile()
    if (draining.exists()) return@synchronized draining.readText()
    val file = store.eventsFile()
    if (!file.exists()) return@synchronized ""
    if (!file.renameTo(draining)) return@synchronized ""
    draining.readText()
  }

  fun ack() = synchronized(FILE_LOCK) {
    val draining = store.drainingEventsFile()
    if (draining.exists()) draining.delete()
    Unit
  }
}
