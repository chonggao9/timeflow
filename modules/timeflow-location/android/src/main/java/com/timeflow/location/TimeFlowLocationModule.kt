package com.timeflow.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import android.os.SystemClock
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

private const val MAX_AGE_MS = 30_000L
private const val CACHE_ACCURACY_M = 50f

private fun Location.usable() = latitude in -90.0..90.0 && longitude in -180.0..180.0 &&
  hasAccuracy() && accuracy.isFinite() && accuracy >= 0 &&
  (SystemClock.elapsedRealtimeNanos() - elapsedRealtimeNanos) in 0L..MAX_AGE_MS * 1_000_000L

private fun Location.result(source: String) = mapOf(
  "provider" to source, "latitude" to latitude, "longitude" to longitude,
  "accuracy" to accuracy, "timestamp" to time.toDouble()
)

@SuppressLint("MissingPermission")
class TimeFlowLocationModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext).applicationContext
  private val manager get() = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

  override fun definition() = ModuleDefinition {
    Name("TimeFlowLocation")

    AsyncFunction("enabled") { LocationManagerCompat.isLocationEnabled(manager) }

    AsyncFunction("position") Coroutine { cacheOnly: Boolean ->
      val fine = granted(Manifest.permission.ACCESS_FINE_LOCATION)
      if (!fine && !granted(Manifest.permission.ACCESS_COARSE_LOCATION)) {
        return@Coroutine mapOf("reason" to "permission")
      }
      if (!LocationManagerCompat.isLocationEnabled(manager)) {
        return@Coroutine mapOf("reason" to "services-off")
      }
      try {
        locate(cacheOnly, fine) ?: mapOf("reason" to "unavailable")
      } catch (_: SecurityException) {
        mapOf("reason" to "permission")
      }
    }

    AsyncFunction("address") Coroutine { lat: Double, lng: Double ->
      withContext(Dispatchers.IO) {
        if (!Geocoder.isPresent()) return@withContext null
        @Suppress("DEPRECATION")
        val address = Geocoder(context).getFromLocation(lat, lng, 1)?.firstOrNull()
        address?.getAddressLine(0) ?: address?.featureName ?: address?.locality
      }
    }
  }

  private fun granted(permission: String) =
    context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private suspend fun locate(cacheOnly: Boolean, fine: Boolean): Map<String, Any>? {
    val providers = listOfNotNull(
      LocationManager.NETWORK_PROVIDER,
      LocationManager.GPS_PROVIDER.takeIf { fine }
    ).filter { manager.isProviderEnabled(it) }
    val google = GoogleApiAvailability.getInstance()
      .isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
    if (google) {
      val fix = tryFused(true, fine)
      if (fix != null && fix.usable() && fix.accuracy <= CACHE_ACCURACY_M) return fix.result("google")
    }
    val cached = providers.mapNotNull { manager.getLastKnownLocation(it) }
      .filter { it.usable() && it.accuracy <= CACHE_ACCURACY_M }
      .minByOrNull { it.accuracy }
    if (cached != null) return cached.result("android")
    if (cacheOnly) return null

    if (google) {
      val fix = tryFused(false, fine)
      if (fix != null && fix.usable()) return fix.result("google")
    }
    val budget = if (google) 3000L else 10000L
    for (provider in providers) {
      val fix = withTimeoutOrNull(budget / providers.size) {
        systemFix(provider)
      }
      if (fix != null && fix.usable()) return fix.result("android")
    }
    return null
  }

  // Play services can become unavailable between the availability check and the request.
  private suspend fun tryFused(cacheOnly: Boolean, fine: Boolean): Location? = try {
    withTimeoutOrNull(if (cacheOnly) 800L else 6200L) { fused(cacheOnly, fine) }
  } catch (cancelled: CancellationException) {
    throw cancelled
  } catch (_: IllegalStateException) {
    null
  }

  private suspend fun fused(cacheOnly: Boolean, fine: Boolean): Location? =
    suspendCancellableCoroutine { continuation ->
      val client = LocationServices.getFusedLocationProviderClient(context)
      val token = CancellationTokenSource()
      continuation.invokeOnCancellation { token.cancel() }
      val task = if (cacheOnly) client.lastLocation else {
        val request = CurrentLocationRequest.Builder()
          .setMaxUpdateAgeMillis(0)
          .setPriority(if (fine) Priority.PRIORITY_HIGH_ACCURACY else Priority.PRIORITY_BALANCED_POWER_ACCURACY)
          .setDurationMillis(6000L)
          .build()
        client.getCurrentLocation(request, token.token)
      }
      task.addOnCompleteListener { continuation.resume(if (it.isSuccessful) it.result else null) }
    }

  private suspend fun systemFix(provider: String): Location? =
    suspendCancellableCoroutine { continuation ->
      val signal = CancellationSignal()
      continuation.invokeOnCancellation { signal.cancel() }
      LocationManagerCompat.getCurrentLocation(manager, provider, signal, { it.run() }) {
        continuation.resume(it)
      }
    }
}
