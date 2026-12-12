package club.tick3t.vouchclock

import android.os.SystemClock
import android.provider.Settings
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VouchBootClockModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("VouchBootClock")
    Function("sample") {
      val context = appContext.reactContext ?: error("Native context unavailable")
      check(Build.VERSION.SDK_INT >= 24) { "Boot count unavailable" }
      val before = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
      val elapsed = SystemClock.elapsedRealtime()
      val after = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
      check(before >= 0 && before == after) { "Boot identity unavailable" }
      mapOf("bootId" to "android:$before", "elapsedMs" to elapsed.toDouble())
    }
  }
}
