package expo.modules.exactalarms

import android.app.AlarmManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// expo-notifications books an exact alarm only when this app may schedule one,
// and otherwise lets Android ring the bell late. From Android 14 a fresh install
// is refused by default, so the app asks the teacher to allow it in Settings.
class ExactAlarmsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExactAlarms")

    // Reports true when it can't tell, so the app never nags without cause.
    Function("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function true
      val alarmManager = appContext.reactContext?.getSystemService(AlarmManager::class.java)
      alarmManager?.canScheduleExactAlarms() ?: true
    }

    // Opens this app's "Alarms & reminders" switch, or its app settings on a
    // device with no such screen. Only called from a tap, so an activity exists.
    AsyncFunction("openExactAlarmSettings") {
      val activity = appContext.currentActivity ?: return@AsyncFunction null
      val packageUri = Uri.parse("package:${activity.packageName}")
      try {
        activity.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri))
      } catch (e: ActivityNotFoundException) {
        activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri))
      }
    }.runOnQueue(Queues.MAIN)
  }
}
