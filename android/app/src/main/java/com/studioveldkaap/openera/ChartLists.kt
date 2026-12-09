package com.studioveldkaap.openera

import android.util.Log
import app.rive.RiveFile
import app.rive.ViewModelInstance
import app.rive.ViewModelInstanceSource
import app.rive.ViewModelSource
import org.json.JSONArray
import org.json.JSONObject

/**
 * Feeds the chart's `ports` and `ships` view-model lists from the server's
 * world, the pattern the Phase 0 spike proved. The script draws them; this only
 * decides what the player may see and in which colour.
 *
 * Items are kept per settlement and per captain and updated in place, so a ship
 * keeps its list item (and the script's glide) from one snapshot to the next.
 */
internal class ChartLists(private val file: RiveFile, private val vm: ViewModelInstance) {
    private val ports = mutableMapOf<String, ViewModelInstance>()
    private val ships = mutableMapOf<String, ViewModelInstance>()
    private var previewCleared = false

    /** What the chart shows for one captain: where, and whether it is a sighting. */
    private data class Mark(val from: Int, val to: Int, val progress: Double, val color: Int, val stranger: Boolean)

    /** `island` maps a settlement id to its 1-based chart index, or 0 when it is not on this chart. */
    suspend fun sync(world: JSONObject, island: (String?) -> Int) {
        try {
            if (!previewCleared) {
                // The scene's preview items stand in offline. The server's world replaces them.
                for (list in listOf("ports", "ships")) repeat(vm.getListSize(list)) { vm.removeFromListAtIndex(list, 0) }
                previewCleared = true
            }
            val colors = factionColors(world.optJSONArray("factions"))
            syncPorts(world, island, colors)
            syncShips(world, island, colors)
        } catch (error: Exception) {
            if (error is kotlinx.coroutines.CancellationException) throw error
            // The chart without markers is still a working chart. Say why in the log.
            Log.w("OpenEra", "Chart lists not updated: ${error.message}", error)
        }
    }

    private suspend fun syncPorts(world: JSONObject, island: (String?) -> Int, colors: Map<String, Int>) {
        val seen = mutableSetOf<String>()
        for (port in world.optJSONArray("settlements").objects()) {
            val id = port.getString("id")
            val index = island(id)
            if (index == 0) continue
            seen += id
            val intel = port.optJSONObject("intelligence")
            val holder = port.optStringOrNull("factionId")
            val color = when {
                holder != null -> colors[holder] ?: UNAFFILIATED
                // No holder and no report means the player does not know; no pennant.
                intel?.optString("source", "unknown") == "unknown" -> UNKNOWN
                else -> UNAFFILIATED
            }
            val item = ports[id] ?: create("MapPort").also { ports[id] = it; vm.appendToList("ports", it) }
            item.setNumber("island", index.toFloat())
            item.setColor("color", color)
            item.setNumber("known", if (intel?.optBoolean("exact") == true || intel?.optBoolean("present") == true) 1f else 0f)
            item.setNumber("battle", if (port.optBoolean("battleInProgress")) 1f else 0f)
        }
        drop("ports", ports, seen)
    }

    private suspend fun syncShips(world: JSONObject, island: (String?) -> Int, colors: Map<String, Int>) {
        val commanderId = world.optString("commanderId")
        val people = world.optJSONArray("characters").objects()
        val commander = people.firstOrNull { it.optString("id") == commanderId }
        val ownFaction = commander?.optStringOrNull("factionId")
        val ownTravel = commander?.optJSONObject("travel")
        val seen = mutableSetOf<String>()
        for (person in people) {
            val id = person.getString("id")
            if (id == commanderId || !person.isNull("captivity")) continue
            val faction = person.optStringOrNull("factionId")
            val mark = markFor(person, island, ownTravel, colors[faction] ?: UNAFFILIATED, faction == null || faction != ownFaction) ?: continue
            seen += id
            val item = ships[id] ?: create("MapShip").also { ships[id] = it; vm.appendToList("ships", it) }
            item.setNumber("id", shipNumber(id))
            item.setNumber("from", mark.from.toFloat())
            item.setNumber("to", mark.to.toFloat())
            item.setNumber("progress", mark.progress.toFloat())
            item.setColor("color", mark.color)
            item.setNumber("kind", if (mark.stranger) 2f else 1f)
        }
        drop("ships", ships, seen)
    }

    /**
     * The best the player knows of one captain, in this order: their own passage
     * (the player's faction sees it exactly), their port, a ship met at sea, and
     * the last party sighting. Nothing known means nothing drawn.
     */
    private fun markFor(person: JSONObject, island: (String?) -> Int, ownTravel: JSONObject?, color: Int, stranger: Boolean): Mark? {
        person.optJSONObject("travel")?.let { travel ->
            val from = island(travel.optStringOrNull("fromId"))
            val to = island(travel.optStringOrNull("toId"))
            if (from > 0 && to > 0) return Mark(from, to, passage(travel), color, stranger)
        }
        island(person.optStringOrNull("locationId")).takeIf { it > 0 }?.let { return Mark(it, 0, 0.0, color, stranger) }
        person.optJSONObject("seaSighting")?.let { sighting ->
            val fromId = sighting.optStringOrNull("fromId")
            val toId = sighting.optStringOrNull("toId")
            val from = island(fromId)
            val to = island(toId)
            if (from > 0 && to > 0) {
                // A sighting carries no position. Met at sea means the same stretch
                // of water as the player's own ship, so read it off her passage.
                val progress = when {
                    ownTravel == null -> 0.5
                    ownTravel.optString("fromId") == fromId && ownTravel.optString("toId") == toId -> passage(ownTravel)
                    ownTravel.optString("fromId") == toId && ownTravel.optString("toId") == fromId -> 1.0 - passage(ownTravel)
                    else -> 0.5
                }
                return Mark(from, to, progress, color, true)
            }
        }
        person.optJSONObject("partySighting")?.let { sighting ->
            island(sighting.optStringOrNull("locationId")).takeIf { it > 0 }?.let { return Mark(it, 0, 0.0, color, true) }
        }
        return null
    }

    private fun passage(travel: JSONObject): Double =
        (1.0 - travel.optDouble("remainingTicks", 0.0) / travel.optDouble("totalTicks", 1.0).coerceAtLeast(1.0)).coerceIn(0.0, 1.0)

    private suspend fun create(name: String): ViewModelInstance =
        ViewModelInstance.create(file, ViewModelInstanceSource.Blank(ViewModelSource.Named(name)))

    private fun drop(list: String, items: MutableMap<String, ViewModelInstance>, keep: Set<String>) {
        for (id in items.keys - keep) {
            val item = items.remove(id) ?: continue
            vm.removeFromList(list, item)
            item.close()
        }
    }

    private companion object {
        /** A pennant nobody can read: transparent, so the script draws none. */
        val UNKNOWN = 0x00000000
        /** No faction: the card's paper colour. */
        val UNAFFILIATED = 0xFFF6F0DD.toInt()

        fun factionColors(factions: JSONArray?): Map<String, Int> = factions.objects().mapNotNull { faction ->
            val hex = faction.optString("color").removePrefix("#")
            if (hex.length != 6) null else faction.getString("id") to (0xFF000000.toInt() or hex.toInt(16))
        }.toMap()

        /** A stable number per captain, so the script can glide one ship between snapshots. */
        fun shipNumber(id: String): Float = id.substringAfterLast('-').toIntOrNull()?.toFloat() ?: (id.hashCode() and 0xFFFF).toFloat()

        fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).map { getJSONObject(it) }

        fun JSONObject.optStringOrNull(key: String): String? =
            if (has(key) && !isNull(key)) optString(key).takeIf { it.isNotEmpty() } else null
    }
}
