package com.studioveldkaap.openera

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.rive.RiveFile
import app.rive.ViewModelInstance
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Reads only the existing player-safe API; game rules remain on the server.
 *
 * The island list and its order come from `GET /api/atlas`, so the chart, the
 * card, and the commands agree on which shore index means what. A shore with no
 * settlement is charted but cannot be sailed to; the refusal happens here, with
 * a readable line, before a command the server would reject.
 */
internal class LocalWorldBridge(file: RiveFile, private val vm: ViewModelInstance, private val endpoint: String) {
    private val mutation = Mutex()
    private val chart = ChartLists(file, vm)
    private var state: JSONObject? = null
    private var receipt: String? = null
    private var islands: List<ChartedIsland> = fallbackIslands
    private var atlasLoaded = false
    private var initialized = false
    private var docked: String? = null
    private var checkInOpened = false
    var selected = 1
    var level = 0

    /** Compose reads these: the check-in panel is open while the script is in journal mode. */
    var mode by mutableIntStateOf(0)
    var connected by mutableStateOf(false)
        private set
    var checkIn by mutableStateOf<CheckIn?>(null)
        private set
    var checkInNote by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set

    private data class ChartedIsland(
        val id: String,
        val name: String,
        val settled: Boolean,
        val note: String,
        val anchorage: String = "no anchorage",
        val landmarks: Int = 0,
    )

    private fun text(key: String, value: String) = vm.setString(key, value)
    private fun number(key: String, value: Number) = vm.setNumber(key, value.toFloat())
    private fun index(id: String?): Int = islands.indexOfFirst { it.id == id }.let { if (it < 0) 1 else it + 1 }
    private fun islandFor(index: Int): ChartedIsland? = islands.getOrNull(index - 1)

    private suspend fun http(path: String, body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        val connection = URI(endpoint + path).toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 2500
            connection.readTimeout = 5000
            if (body != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val payload = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(payload)
            if (code !in 200..299) throw IOException(json.optString("error", "World request failed ($code)"))
            json
        } finally { connection.disconnect() }
    }

    suspend fun refresh() = mutation.withLock {
        try { load() }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { disconnected() }
    }

    /** Geography changes only when the world does; read it once per connection. */
    private suspend fun loadAtlas() {
        if (atlasLoaded) return
        val atlas = http("/api/atlas").getJSONObject("atlas")
        val entries = atlas.getJSONArray("islands")
        val read = (0 until entries.length()).map { at ->
            val island = entries.getJSONObject(at)
            // The atlas carries each island's full local map, so the card can
            // name the anchorage and count the mapped landmarks without a
            // second request.
            val sites = island.optJSONObject("local")?.optJSONArray("sites")?.let { arr ->
                (0 until arr.length()).map { arr.getJSONObject(it) }
            } ?: emptyList()
            ChartedIsland(
                id = island.getString("id"),
                name = island.getString("name"),
                settled = island.getBoolean("settled"),
                note = island.optString("note"),
                anchorage = sites.firstOrNull { it.optString("kind") == "anchorage" }?.optString("name")
                    ?: sites.firstOrNull { it.optString("kind") == "settlement" }?.optString("name")
                    ?: "none charted",
                landmarks = sites.size,
            )
        }
        if (read.isNotEmpty()) islands = read
        atlasLoaded = read.isNotEmpty()
    }

    private suspend fun load() {
        try { loadAtlas() }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: IOException) { /* the state read reports the connection */ }
        val previous = state
        val updated = http("/api/state?limit=200")
        val oldTravel = previous?.let { commander(it).optJSONObject("travel") }
        if (oldTravel != null && commander(updated).optJSONObject("travel") == null) {
            number("pauseRequest", 1)
            val port = islandFor(index(updated.getJSONObject("party").optString("locationId")))?.name ?: "port"
            receipt = "Landfall at $port. Time is paused while you make port."
        }
        state = updated
        val location = updated.getJSONObject("party").optString("locationId")
        if (!initialized) {
            selected = index(location).coerceIn(1, islands.size.coerceAtLeast(1))
            number("selectedIsland", selected)
            initialized = true
        } else if (location.isNotEmpty() && location != docked) {
            // A passage ended or the party was moved: the card follows the party
            // to the port it made rather than staying on the last browsed shore.
            selected = index(location).coerceIn(1, islands.size.coerceAtLeast(1))
            number("selectedIsland", selected)
        }
        docked = location
        render()
        number("serverState", 1)
        checkIn = readCheckIn(updated)
        chart.sync(updated) { id -> islands.indexOfFirst { it.id == id } + 1 }
        connected = true
        if (!checkInOpened) {
            // The check-in comes first: a captain who has been away reads what
            // needs them before the chart.
            checkInOpened = true
            if ((checkIn?.attention ?: 0) > 0) number("action", 12)
        }
    }

    private fun commander(world: JSONObject): JSONObject {
        val people = world.getJSONArray("characters")
        return (0 until people.length()).map { people.getJSONObject(it) }
            .first { it.getString("id") == world.getString("commanderId") }
    }

    private fun disconnected() {
        connected = false
        if (state == null) {
            text("sourceText", "Visual preview · $endpoint unavailable")
        } else {
            number("serverState", 2)
            number("pauseRequest", 1)
            text("sourceText", "Disconnected · world paused")
            text("logText", "Lost the world at $endpoint. Your save is kept on the host.")
        }
    }

    suspend fun perform(code: Int) = mutation.withLock {
        try {
            val world = state ?: throw IOException("Connect the local world first.")
            if (code == 1) {
                val result = http("/api/advance", JSONObject().put("ticks", 1))
                if (result.optBoolean("pausedForBattle") || result.optBoolean("attentionUpdated")) {
                    number("pauseRequest", 1)
                    receipt = result.optString("pauseNote", "The world needs your attention.")
                } else receipt = null
            } else {
                val targetIndex = code % 100
                val target = islandFor(targetIndex) ?: throw IOException("Choose a port first.")
                if (!target.settled) {
                    // No command exists for landing on a wild shore yet. Say so
                    // instead of sending one the server would refuse.
                    number("pauseRequest", 1)
                    receipt = "${target.name} has no harbour. Chart a port before you order a landing."
                    text("logText", receipt!!.take(145))
                    return@withLock
                }
                if (settlement(world, target.id) == null) {
                    // A Tier 1 port the atlas charts before the world seeds it.
                    number("pauseRequest", 1)
                    receipt = "${target.name} is charted, but this world has no port there yet."
                    text("logText", receipt!!.take(145))
                    return@withLock
                }
                val party = world.getJSONObject("party")
                val action = if (code >= 200) "buy-resource" else if (party.optString("locationId") == target.id) "survey" else "travel"
                val request = JSONObject()
                    .put("playerId", world.getJSONObject("player").getString("id"))
                    .put("type", "character-action").put("action", action).put("targetId", target.id)
                    .put("source", "purse")
                if (action == "buy-resource") request.put("resource", "provisions").put("quantity", 12)
                http("/api/commands", request)
                val result = http("/api/advance", JSONObject().put("ticks", 1))
                receipt = when (action) {
                    "travel" -> "Course set for ${target.name}. Passage is paid from your purse."
                    "survey" -> "Shore survey ordered. Your latest report is shown."
                    else -> "Provision order sent. Your hold and purse show the current totals."
                }
                if (action != "travel" || result.optBoolean("pausedForBattle") || result.optBoolean("attentionUpdated")) number("pauseRequest", 1)
            }
            load()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: IOException) {
            number("pauseRequest", 1)
            receipt = error.message ?: "The order could not be carried out."
            text("logText", receipt!!.take(145))
            // A rejected command is not a connection loss. A later read distinguishes them.
            try { load() } catch (cancelled: CancellationException) { throw cancelled } catch (_: Exception) { disconnected() }
        } catch (error: Exception) {
            number("pauseRequest", 1)
            text("logText", "The world could not complete this request. ${error.message.orEmpty()}".take(145))
        } finally { number("networkRequest", 0) }
    }

    /**
     * The server's own `briefing`, unchanged in substance. The decisions offered
     * per item mirror the dashboard's, so both clients ask the same questions.
     */
    private fun readCheckIn(world: JSONObject): CheckIn? {
        val briefing = world.optJSONObject("briefing") ?: return null
        val ports = world.optJSONArray("settlements")?.let { arr -> (0 until arr.length()).associate { arr.getJSONObject(it).let { p -> p.getString("id") to p.getString("name") } } } ?: emptyMap()
        val battle = world.optJSONObject("combat")?.optJSONObject("commandedBattle")
        val entries = briefing.optJSONArray("items")
        val items = (0 until (entries?.length() ?: 0)).map { at ->
            val item = entries!!.getJSONObject(at)
            val port = item.optStringOrNull("settlementId")
            val decisions = when (item.optString("action")) {
                "confirm-order" -> listOf(Decision("Confirm completion", "confirm-order"))
                "review-surrender" -> listOf(Decision("Accept and claim", "claim-settlement"), Decision("Decline and fight on", "decline-surrender", danger = true))
                "review-battle" -> listOfNotNull(
                    Decision("Fight on · next watch", "advance"),
                    if (battle?.optBoolean("canRetreat") == true) Decision("Withdraw to ${battle.optString("retreatDestinationName", "open water")}", "retreat-battle", danger = true) else null,
                )
                "review-captivity" -> listOf(Decision("Escape · it wounds you", "escape-captivity", danger = true))
                "review-provisions" -> if (item.optBoolean("aboard")) listOf(Decision("Buy provisions here", "buy-provisions")) else emptyList()
                else -> emptyList()
            }
            CheckInItem(
                id = item.getString("id"),
                severity = item.optString("severity", "info"),
                actionRequired = item.optBoolean("actionRequired"),
                title = item.optString("title"),
                summary = item.optString("summary"),
                day = item.optDouble("day", 0.0),
                settlementId = port?.takeIf { id -> islands.any { it.id == id } },
                place = port?.let { ports[it] ?: islands.firstOrNull { island -> island.id == it }?.name },
                acknowledgeable = item.optBoolean("acknowledgeable"),
                throughSequence = if (item.has("throughSequence") && !item.isNull("throughSequence")) item.getInt("throughSequence") else null,
                characterId = item.optStringOrNull("characterId"),
                orderId = item.optStringOrNull("orderId"),
                battleId = item.optStringOrNull("battleId") ?: battle?.optStringOrNull("id"),
                decisions = decisions,
            )
        }
        return CheckIn(
            attention = briefing.optInt("attentionCount"),
            omitted = briefing.optInt("omittedInfoCount"),
            officer = briefing.optJSONObject("reportingOfficer")?.optStringOrNull("name"),
            today = world.getInt("tick").toDouble() / world.getInt("ticksPerDay").coerceAtLeast(1),
            items = items,
        )
    }

    /** "Noted": the server keeps acknowledgements, so a noted report stays noted on every client. */
    suspend fun acknowledge(items: List<CheckInItem>) = checkInRequest {
        val player = playerId()
        for (item in items) {
            val body = JSONObject().put("playerId", player).put("itemId", item.id)
            item.throughSequence?.let { body.put("routineThroughSequence", it) }
            http("/api/briefing/acknowledge", body)
        }
        checkInNote = if (items.size == 1) "Noted." else "${items.size} reports noted."
    }

    /**
     * A decision is a queued command, and the world resolves commands on its next
     * watch. Until the server keeps its own clock (Phase 1, sim side), the client
     * advances that watch, as the chart's orders already do.
     */
    suspend fun decide(item: CheckInItem, decision: Decision) = checkInRequest {
        val player = playerId()
        val command = when (decision.command) {
            "confirm-order" -> JSONObject().put("type", "confirm-order").put("characterId", item.characterId).put("orderId", item.orderId)
            "retreat-battle" -> JSONObject().put("type", "retreat-battle").put("battleId", item.battleId)
            "escape-captivity" -> JSONObject().put("type", "escape-captivity")
            "claim-settlement", "decline-surrender", "buy-provisions" -> JSONObject().put("type", "character-action").put("action", decision.command)
            else -> null
        }
        if (command != null) http("/api/commands", command.put("playerId", player))
        val result = http("/api/advance", JSONObject().put("ticks", 1))
        checkInNote = result.optStringOrNull("pauseNote") ?: when (decision.command) {
            "advance" -> "The fight goes on. One watch has passed."
            else -> "Order given. One watch has passed."
        }
    }

    /** Show a port the check-in names: the chart turns to it and opens its card. */
    fun focus(settlementId: String) {
        val at = islands.indexOfFirst { it.id == settlementId }
        if (at < 0) return
        selected = at + 1
        number("selectedIsland", selected)
        number("action", 13)
    }

    fun closeCheckIn() {
        checkInNote = null
        number("action", 14)
    }

    private fun playerId(): String =
        state?.getJSONObject("player")?.getString("id") ?: throw IOException("Connect the local world first.")

    private suspend fun checkInRequest(block: suspend () -> Unit) = mutation.withLock {
        busy = true
        try {
            block()
            load()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: IOException) {
            checkInNote = error.message ?: "The world refused that."
            try { load() } catch (cancelled: CancellationException) { throw cancelled } catch (_: Exception) { disconnected() }
        } catch (error: Exception) {
            checkInNote = "The world could not complete this request. ${error.message.orEmpty()}"
        } finally { busy = false }
    }

    fun render() {
        val world = state ?: return
        val party = world.getJSONObject("party")
        val commander = commander(world)
        val travel = commander.optJSONObject("travel")
        val tick = world.getInt("tick")
        val ticksPerDay = world.getInt("ticksPerDay").coerceAtLeast(1)
        val watches = listOf("MORNING", "MIDDAY", "AFTERNOON", "EVENING", "NIGHT", "DAWN")
        val purse = party.getJSONObject("hold").getDouble("money")
        val supplies = party.getDouble("provisions")
        text("goldText", "${purse.roundToInt()} gold")
        text("suppliesText", "${supplies.roundToInt()} supplies")
        text("conditionText", "${commander.getInt("sailors")} sailors · ${commander.getJSONObject("troops").getInt("count")} troops")
        text("clockText", "DAY %02d · %s".format(tick / ticksPerDay + 1, watches[tick % watches.size]))
        number("serverTick", tick)
        number("shipFrom", index(travel?.optString("fromId") ?: party.optString("locationId")))
        number("shipTo", if (travel == null) 0 else index(travel.optString("toId")))
        number("shipProgress", if (travel == null) 0.0 else 1.0 - travel.getDouble("remainingTicks") / travel.getDouble("totalTicks").coerceAtLeast(1.0))
        number("secondaryDisplay", 1)
        val events = world.getJSONArray("events")
        val meaningful = (0 until events.length()).map { events.getJSONObject(it) }.filter {
            it.optString("actorId") == world.getString("commanderId") ||
                it.optString("type") in setOf("settlement-claimed", "battle-resolved", "character-captured", "secession-declared")
        }.filter { it.optString("type") !in setOf("decision-made", "agency-reviewed", "character-upkeep", "briefing-item-acknowledged", "reporting-officer-assigned") }
        val latest = meaningful.maxByOrNull { it.optInt("sequence") }?.optString("summary")
            ?: "The sea is quiet. Choose a shore to explore."
        text("logText", (receipt ?: latest).take(145))
        val island = islandFor(selected.coerceIn(1, islands.size.coerceAtLeast(1))) ?: fallbackIslands.first()
        if (mode == 1) {
            text("category", "YOUR COMPANY")
            text("selectedName", "The Wayfarer")
            text("factionText", "Captain ${commander.getString("name")}")
            text("description", "${commander.getInt("sailors")} sailors and ${commander.getJSONObject("troops").getInt("count")} troops serve aboard your ship.")
            text("factOne", "Morale   ${commander.getDouble("morale").roundToInt()}% · Health   ${commander.getDouble("health").roundToInt()}%")
            text("factTwo", "Provisions   %.1f days aboard".format(party.getDouble("runwayDays")))
            text("factThree", "Company   ${commander.getInt("sailors")} sailors · ${commander.getJSONObject("troops").getInt("count")} troops")
            text("actionText", "Return to chart")
            text("sourceText", "Live world · exact company condition")
        } else if (mode == 2) {
            text("category", "THE CAPTAIN’S JOURNAL")
            text("selectedName", "Ship’s log")
            text("factionText", "Day ${tick / ticksPerDay + 1} · watch ${tick % ticksPerDay + 1}")
            text("description", (receipt ?: latest).take(120))
            text("factOne", "World history   ${world.getJSONObject("eventPage").optInt("total")} entries")
            text("factTwo", "Company morale   ${commander.getDouble("morale").roundToInt()}%")
            text("factThree", "Watches      ${tick % ticksPerDay + 1} of $ticksPerDay")
            text("actionText", "Return to chart")
            text("sourceText", "Live world · captain-visible reports")
        } else if (!island.settled) {
            text("category", if (level == 1) "ASHORE · LANDFALL" else "UNCLAIMED SHORE")
            text("selectedName", island.name)
            text("factionText", "No flag")
            text("description", island.note.ifEmpty { "Bare shore, no harbour, no flag." })
            text("factOne", "Landing     No harbour")
            text("factTwo", "Landmarks   ${island.landmarks} charted")
            text("factThree", "Anchorage   None charted")
            // Ashore, the primary button is the way back to the sea. The
            // script closes the island locally, so this needs no server order.
            text("actionText", if (level == 1) "Return to sea" else "No harbour")
            text("sourceText", "Chart only · no settlement reported")
        } else if (settlement(world, island.id) == null) {
            // Charted on the Tier 1 sea, not yet seeded in this world: a place
            // on the map with no reports and no passage to book.
            text("category", "A CHARTED PORT")
            text("selectedName", island.name)
            text("factionText", "No reports")
            text("description", island.note.ifEmpty { "A harbour on the chart. No captain has brought news of it." })
            text("factOne", "Harbour     Charted")
            text("factTwo", "Passage     Not yet open")
            text("factThree", "Landmarks   ${island.landmarks} charted")
            text("actionText", "Not yet open")
            text("sourceText", "Chart only · not in this world yet")
        } else {
            val portId = island.id
            val port = settlement(world, portId)!!
            val present = party.optString("locationId") == portId
            val intel = port.optJSONObject("intelligence")
            val exact = intel?.optBoolean("exact") == true || intel?.optBoolean("present") == true
            val source = intel?.optString("source", "unknown") ?: "unknown"
            val faction = when (port.optString("factionId")) {
                "world-government" -> "World Government"
                "free-tide" -> "Free Tide Compact"
                "null", "" -> if (source == "unknown") "Allegiance unknown" else "Independent port"
                else -> "Local faction"
            }
            text("category", if (present && level == 1) "ASHORE · LANDFALL" else if (present) "AT ANCHOR" else if (travel != null) "PASSAGE UNDERWAY" else "CHARTED WATERS")
            text("selectedName", port.getString("name"))
            text("factionText", faction)
            text("description", descriptions[portId] ?: island.note)
            val garrison = if (port.isNull("garrison")) "Unknown" else "${if (exact) "" else "~"}${port.getDouble("garrison").roundToInt()}${if (exact) "" else " reported"}"
            text("factOne", if (level == 1) "Anchorage   ${island.anchorage}" else "Garrison   $garrison")
            text("factTwo", if (travel != null) "Landfall   ${travel.getInt("remainingTicks")} watches away" else if (level == 1) "Landmarks   ${island.landmarks} charted" else if (present) "In port · ${purse.roundToInt()} gold in purse" else if (port.isNull("travelTicks")) "Passage   Unavailable" else "Passage   ${port.getInt("travelTicks")} watches · ${port.optDouble("passageCost").roundToInt()} gold")
            text("factThree", if (level == 1) "Ashore      Seen from the landing" else if (present) "Landmarks   ${island.landmarks} charted" else if (exact) "Reported   This watch" else "Reported   ${source} · ${intel?.optInt("ageTicks") ?: 0} watches old")
            text("actionText", if (present && level == 1) "Return to sea" else if (travel != null) "Under sail…" else if (present) "Go ashore" else "Travel to")
            text("sourceText", if (exact) "Live world · observed this watch" else "$source · ${intel?.optInt("ageTicks") ?: 0} watches old")
            val provisions = port.optJSONObject("market")?.optJSONObject("resources")?.optJSONObject("provisions")
            if (present && level == 0 && provisions != null && travel == null && provisions.optInt("maxBuy") >= 12) {
                text("secondaryText", "12 provisions · %.2f gold".format(java.util.Locale.US, provisions.getDouble("price") * 12))
                number("secondaryDisplay", 0)
            } else if (present && level == 1) {
                // Ashore the second option is the survey, not the chandlery.
                text("secondaryText", "Survey the shore")
                number("secondaryDisplay", 0)
            }
        }
    }

    private fun JSONObject.optStringOrNull(key: String): String? =
        if (has(key) && !isNull(key)) optString(key).takeIf { it.isNotEmpty() } else null

    /** The world's settlement on a charted port, or null when the world has not seeded it. */
    private fun settlement(world: JSONObject, id: String): JSONObject? {
        val ports = world.optJSONArray("settlements") ?: return null
        return (0 until ports.length()).map { ports.getJSONObject(it) }.firstOrNull { it.optString("id") == id }
    }

    private companion object {
        /** Matches the atlas order (`app/atlas.luau`), which the chart's art slots in `app/scene.rml` follow. */
        val fallbackIslands = listOf(
            ChartedIsland("crown-harbor", "Crown Harbor", true, "White walls under snow-capped peaks."),
            ChartedIsland("verdant-cay", "Verdant Cay", true, "Green pasture and terracotta rooftops."),
            ChartedIsland("cinder-key", "Cinder Key", true, "Black cliffs and a quiet caldera."),
            ChartedIsland("glassport", "Glassport", true, "A trading port beyond the northern shoals."),
            ChartedIsland("gulls-rest", "Gull's Rest", false, "Bare granite and a broken spar."),
            ChartedIsland("brinewatch", "Brinewatch", false, "Sunken rocks and a broken watchtower."),
            ChartedIsland("lanternfall", "Lanternfall", true, "A lighthouse town that keeps the Glass Strait."),
            ChartedIsland("saltwick", "Saltwick", true, "Salt pans and stilt houses on the southern flats."),
            ChartedIsland("tern-haven", "Tern Haven", true, "A granite harbour on the windward edge, loud with terns."),
            ChartedIsland("sablecove", "Sablecove", true, "Black-sand beaches and a smoky foundry town."),
            ChartedIsland("highmoor", "Highmoor", true, "Moorland farms under a cold peak, west of the Crown."),
            ChartedIsland("wreckers-teeth", "Wrecker's Teeth", false, "A ring of reef and broken stone."),
            ChartedIsland("ashfall", "Ashfall", false, "A smoking cinder cone. Nothing grows, and no one lands."),
            ChartedIsland("fernholm", "Fernholm", false, "Fern forest and fresh springs. Charted, never settled."),
        )
        val descriptions = mapOf(
            "crown-harbor" to "White walls, snow-capped peaks, and a sheltered harbor. Your northern home port.",
            "verdant-cay" to "Green pasture and terracotta rooftops. Merchant sails rest in the sheltered cove.",
            "cinder-key" to "Black cliffs and a quiet caldera. Timber yards cluster around a narrow landing.",
            "glassport" to "A busy trading port beyond the northern shoals. News arrives with the tide.",
        )
    }
}

internal data class Decision(val label: String, val command: String, val danger: Boolean = false)

internal data class CheckInItem(
    val id: String,
    val severity: String,
    val actionRequired: Boolean,
    val title: String,
    val summary: String,
    /** World days since the start, as the server reports them. */
    val day: Double,
    /** Set only when the port is on this chart, so "Show on chart" always lands. */
    val settlementId: String?,
    val place: String?,
    val acknowledgeable: Boolean,
    val throughSequence: Int?,
    val characterId: String?,
    val orderId: String?,
    val battleId: String?,
    val decisions: List<Decision>,
)

internal data class CheckIn(
    val attention: Int,
    val omitted: Int,
    val officer: String?,
    val today: Double,
    val items: List<CheckInItem>,
)
