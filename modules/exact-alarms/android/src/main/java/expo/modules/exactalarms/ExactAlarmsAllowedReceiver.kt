package expo.modules.exactalarms

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import expo.modules.notifications.service.delegates.ExpoSchedulingDelegate
import kotlin.concurrent.thread

// Android sends this when "Alarms & reminders" is switched on, never when it is
// switched off. Bells booked before that stay inexact until they are booked
// again, and the teacher may not come back to the app after Settings, so book
// the pending ones again here, the way expo-notifications does after a reboot.
class ExactAlarmsAllowedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED) return
    val result = goAsync()
    thread {
      try {
        ExpoSchedulingDelegate(context).setupScheduledNotifications()
      } finally {
        result.finish()
      }
    }
  }
}
