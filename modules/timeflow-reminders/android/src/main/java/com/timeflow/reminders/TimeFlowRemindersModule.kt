package com.timeflow.reminders

import android.app.AlarmManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TimeFlowRemindersModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext).applicationContext

  override fun definition() = ModuleDefinition {
    Name("TimeFlowReminders")

    Function("canScheduleExactAlarms") {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
        requireNotNull(context.getSystemService(AlarmManager::class.java)).canScheduleExactAlarms()
    }

    AsyncFunction("openSettings") { exact: Boolean, channelId: String? ->
      val app = context.packageName
      val uri = Uri.fromParts("package", app, null)
      val intent = when {
        exact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
          Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, uri)
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && channelId != null ->
          Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, app)
            .putExtra(Settings.EXTRA_CHANNEL_ID, channelId)
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ->
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, app)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri)
      }
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
