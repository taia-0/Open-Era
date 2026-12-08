package com.studioveldkaap.openera

import android.content.Context
import java.net.URI

/**
 * Where the phone finds the world, in priority order:
 *
 * 1. A `server` intent extra, so a test harness can point at a tunnel without
 *    rebuilding: `adb shell am start -e server https://host ...`
 * 2. The last endpoint chosen on this device.
 * 3. `BuildConfig.SERVER_ENDPOINT`, set at build time with `-PopenEraServer=`.
 * 4. USB loopback, which `adb reverse tcp:4318 tcp:4318` exposes.
 *
 * A tunnel or a deployed host is HTTPS, so no cleartext exemption is needed.
 * Loopback is the only cleartext host Android permits (see the network config).
 */
internal object ServerEndpoint {
    const val EXTRA = "server"
    const val DEFAULT = "http://127.0.0.1:4318"
    private const val PREFERENCES = "open-era"
    private const val KEY = "server"

    fun resolve(context: Context, requested: String?): String {
        val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        val endpoint = normalize(requested)
            ?: normalize(preferences.getString(KEY, null))
            ?: normalize(BuildConfig.SERVER_ENDPOINT)
            ?: DEFAULT
        preferences.edit().putString(KEY, endpoint).apply()
        return endpoint
    }

    /** `http(s)://host[:port][/base]`, or null when the text is not a server URL. */
    fun normalize(raw: String?): String? {
        val text = raw?.trim().orEmpty()
        if (text.isEmpty()) return null
        return try {
            val uri = URI(text)
            val scheme = uri.scheme?.lowercase() ?: return null
            if (scheme != "http" && scheme != "https") return null
            val host = uri.host?.takeIf { it.isNotEmpty() } ?: return null
            val port = if (uri.port > 0) ":${uri.port}" else ""
            val path = uri.path.orEmpty().trimEnd('/')
            "$scheme://$host$port$path"
        } catch (_: Exception) {
            null
        }
    }
}
