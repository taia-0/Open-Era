package com.studioveldkaap.openera

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.floor

/**
 * The check-in: the first native screen of the real app. It reads the server's
 * briefing as it is and offers the same decisions the dashboard does. Colours,
 * type and corner radii are the chart card's, from `app/scene.rml`, at the
 * scale the card renders on a phone.
 */
private object Card {
    val paper = Color(0xFFF6F0DD)
    val ink = Color(0xFF244B51)
    val category = Color(0xFF7B8C71)
    val name = Color(0xFF203F46)
    val allegiance = Color(0xFF64876A)
    val rule = Color(0xFFD9D5BF)
    val body = Color(0xFF5D706C)
    val factsFill = Color(0xFFE6E7D4)
    val factsText = Color(0xFF36554C)
    val primary = Color(0xFF245D59)
    val primaryStroke = Color(0xFF183F43)
    val primaryLabel = Color(0xFFFFF3D4)
    val secondary = Color(0xFFE5D8AE)
    val secondaryStroke = Color(0xFFC3B17E)
    val secondaryLabel = Color(0xFF5C512D)
    val age = Color(0xFF92927F)
    val action = Color(0xFFB4532F)
    val warning = Color(0xFFC79A3A)
    val info = Color(0xFF7B8C71)
}

private val nunito = FontFamily(Font(R.font.nunito))
private val bree = FontFamily(Font(R.font.bree_serif))

@Composable
internal fun CheckInPanel(bridge: LocalWorldBridge, onAcknowledge: (List<CheckInItem>) -> Unit, onDecide: (CheckInItem, Decision) -> Unit, modifier: Modifier = Modifier) {
    val checkIn = bridge.checkIn
    val busy = bridge.busy
    Column(
        modifier
            .fillMaxHeight()
            .width(360.dp)
            .padding(10.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Card.paper)
            .border(1.5.dp, Card.ink, RoundedCornerShape(14.dp))
            // The panel is a sheet over the chart; taps on it must not reach the map.
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
            .padding(horizontal = 16.dp, vertical = 14.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text("THE CAPTAIN’S CHECK-IN", style = label(9.sp, Card.category).copy(letterSpacing = 1.2.sp))
                // The server counts warnings as attention too. The headline
                // separates what needs a decision from what only needs reading.
                val decisions = checkIn?.items.orEmpty().count { it.actionRequired }
                val reading = (checkIn?.items?.size ?: 0) - decisions
                Text(
                    when {
                        decisions == 1 -> "1 needs you"
                        decisions > 1 -> "$decisions need you"
                        reading == 1 -> "1 report to read"
                        reading > 1 -> "$reading reports to read"
                        else -> "All quiet"
                    },
                    style = TextStyle(fontFamily = bree, fontSize = 19.sp, color = Card.name),
                )
                Text(
                    listOfNotNull(
                        checkIn?.let { "Day ${floor(it.today).toInt() + 1}" },
                        checkIn?.officer?.let { "reports via $it" } ?: "direct reports",
                    ).joinToString(" · "),
                    style = label(10.sp, Card.allegiance),
                )
            }
            CardButton("Back to chart", primary = false, enabled = true) { bridge.closeCheckIn() }
        }
        Spacer(Modifier.height(8.dp))
        Box(Modifier.fillMaxWidth().height(1.dp).background(Card.rule))
        bridge.checkInNote?.let { note ->
            Text(note, style = label(11.sp, Card.factsText), modifier = Modifier.padding(top = 8.dp))
        }
        val items = checkIn?.items.orEmpty()
        val sections = listOf(
            "NEEDS YOU" to items.filter { it.actionRequired },
            "WARNINGS" to items.filter { !it.actionRequired && it.severity == "warning" },
            "REPORTS" to items.filter { !it.actionRequired && it.severity != "warning" },
        ).filter { it.second.isNotEmpty() }
        if (items.isEmpty()) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Text(
                    if (checkIn == null) "Waiting for the world…" else "Nothing needs you. The chart is yours.",
                    style = label(13.sp, Card.body),
                )
            }
        } else {
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((title, entries) in sections) {
                    item(key = "section:$title") {
                        Text(title, style = label(9.sp, Card.category).copy(letterSpacing = 1.2.sp), modifier = Modifier.padding(top = 10.dp))
                    }
                    items(entries, key = { it.id }) { entry ->
                        CheckInRow(entry, checkIn!!.today, busy, onAcknowledge, onDecide) { bridge.focus(it) }
                    }
                }
                if ((checkIn?.omitted ?: 0) > 0) {
                    item(key = "omitted") {
                        Text("${checkIn!!.omitted} older background report(s) not shown.", style = label(10.sp, Card.age), modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
        val routine = items.filter { !it.actionRequired && it.acknowledgeable }
        if (routine.size > 1) {
            Spacer(Modifier.height(8.dp))
            CardButton("Note all ${routine.size} reports", primary = true, enabled = !busy, modifier = Modifier.fillMaxWidth()) { onAcknowledge(routine) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CheckInRow(
    item: CheckInItem,
    today: Double,
    busy: Boolean,
    onAcknowledge: (List<CheckInItem>) -> Unit,
    onDecide: (CheckInItem, Decision) -> Unit,
    onFocus: (String) -> Unit,
) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(9.dp)).background(Card.factsFill).padding(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(7.dp).clip(CircleShape).background(
                    when {
                        item.actionRequired -> Card.action
                        item.severity == "warning" -> Card.warning
                        else -> Card.info
                    },
                ),
            )
            Spacer(Modifier.width(7.dp))
            Text(item.title.trimEnd('.'), style = TextStyle(fontFamily = bree, fontSize = 14.sp, color = Card.name), modifier = Modifier.weight(1f))
        }
        Text(item.summary, style = TextStyle(fontFamily = nunito, fontSize = 12.sp, lineHeight = 16.sp, color = Card.factsText), modifier = Modifier.padding(top = 4.dp))
        Text(listOfNotNull(age(item.day, today), item.place).joinToString(" · "), style = label(10.sp, Card.age), modifier = Modifier.padding(top = 4.dp))
        val hasButtons = item.decisions.isNotEmpty() || item.acknowledgeable || item.settlementId != null
        if (hasButtons) {
            FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (decision in item.decisions) {
                    CardButton(decision.label, primary = !decision.danger, enabled = !busy) { onDecide(item, decision) }
                }
                if (item.acknowledgeable) CardButton("Noted", primary = false, enabled = !busy) { onAcknowledge(listOf(item)) }
                item.settlementId?.let { port -> CardButton("Show on chart", primary = false, enabled = true, quiet = true) { onFocus(port) } }
            }
        }
    }
}

/** Ages read in world days, which pace C makes real days. */
private fun age(day: Double, today: Double): String {
    val days = floor(today).toInt() - floor(day).toInt()
    return when {
        days <= 0 -> "Today"
        days == 1 -> "Yesterday"
        else -> "$days days ago"
    }
}

private fun label(size: TextUnit, color: Color) =
    TextStyle(fontFamily = nunito, fontSize = size, color = color, fontWeight = FontWeight.Normal)

@Composable
private fun CardButton(text: String, primary: Boolean, enabled: Boolean, modifier: Modifier = Modifier, quiet: Boolean = false, onClick: () -> Unit) {
    val shape = RoundedCornerShape(10.dp)
    val fill = if (quiet) Color.Transparent else if (primary) Card.primary else Card.secondary
    val stroke = if (quiet) Card.secondaryStroke else if (primary) Card.primaryStroke else Card.secondaryStroke
    val ink = if (quiet) Card.ink else if (primary) Card.primaryLabel else Card.secondaryLabel
    Box(
        modifier
            .alpha(if (enabled) 1f else 0.5f)
            .clip(shape)
            .background(fill)
            .border(1.dp, stroke, shape)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = TextStyle(fontFamily = nunito, fontSize = 12.sp, color = ink))
    }
}
