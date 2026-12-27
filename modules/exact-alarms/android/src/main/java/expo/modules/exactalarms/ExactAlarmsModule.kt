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

    // Opens this app's "Alarms & reminders" switch, or its app settings where a
    // device has no such screen.
    AsyncFunction("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction
      val context = appContext.currentActivity ?: appContext.reactContext ?: return@AsyncFunction
      val packageUri = Uri.parse("package:${context.packageName}")
      fun open(action: String) {
        val intent = Intent(action, packageUri)
        if (appContext.currentActivity == null) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
      try {
        open(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
      } catch (e: ActivityNotFoundException) {
        open(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
      }
    }.runOnQueue(Queues.MAIN)
  }
}
