package com.studioveldkaap.openera

import android.content.Intent
import android.os.Bundle
import android.view.WindowInsets
import android.view.WindowInsetsController
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import app.rive.Fit
import app.rive.Result
import app.rive.Rive
import app.rive.RiveFileSource
import app.rive.RiveLog
import app.rive.ViewModelInstanceSource
import app.rive.ViewModelSource
import app.rive.rememberRiveFile
import app.rive.rememberRiveWorker
import app.rive.rememberViewModelInstanceResult
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * The chart, its art and its controls are the signed Rive file. Screens that are
 * lists and decisions are native and sit over it; the check-in is the first.
 */
class MainActivity : ComponentActivity() {
    private var endpoint by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.insetsController?.apply {
            hide(WindowInsets.Type.systemBars())
            systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        app.rive.runtime.kotlin.core.Rive.init(this)
        RiveLog.logger = RiveLog.LogcatLogger()
        endpoint = ServerEndpoint.resolve(this, intent?.getStringExtra(ServerEndpoint.EXTRA))
        setContent {
            key(endpoint) { OpenEra(endpoint) }
        }
    }

    /** A harness may point the running app at a new host without reinstalling. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        endpoint = ServerEndpoint.resolve(this, intent.getStringExtra(ServerEndpoint.EXTRA))
    }
}

private val OPEN_SEA = Color(0xFF258F98)
private val WATERS_VEIL = Color(0xFF1B6773)

@Composable
private fun OpenEra(endpoint: String) {
    val worker = rememberRiveWorker()
    val file = rememberRiveFile(RiveFileSource.RawRes.from(R.raw.open_era), worker)
    // The artboard is letterboxed on a wide phone; the strips match the sea,
    // and the veil the island waters view lays over it.
    var inWaters by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize().background(if (inWaters) WATERS_VEIL else OPEN_SEA), contentAlignment = Alignment.Center) {
        when (file) {
            is Result.Loading -> Text("Charting the Sunward Isles…", color = Color(0xFFF4EEDC))
            is Result.Error -> Text("Could not open the chart: ${file.throwable.message}", color = Color.White)
            is Result.Success -> {
                val model = rememberViewModelInstanceResult(file.value, ViewModelInstanceSource.Default(ViewModelSource.Named("WorldUi")))
                when (model) {
                    is Result.Loading -> Unit
                    is Result.Error -> Text("Could not bind the chart: ${model.throwable.message}", color = Color.White)
                    is Result.Success -> {
                        val vm = model.value
                        val bridge = remember(vm, endpoint) { LocalWorldBridge(file.value, vm, endpoint) }
                        val scope = rememberCoroutineScope()
                        LaunchedEffect(bridge) {
                            launch { vm.getNumberFlow("selectedIsland").collect { bridge.selected = it.toInt(); bridge.render() } }
                            launch { vm.getNumberFlow("viewMode").collect { bridge.mode = it.toInt(); bridge.render() } }
                            launch { vm.getNumberFlow("viewLevel").collect { bridge.level = it.toInt(); inWaters = bridge.level == 2; bridge.render() } }
                            launch {
                                vm.getNumberFlow("networkRequest").collect { request ->
                                    if (request > 0) bridge.perform(request.toInt())
                                }
                            }
                            while (isActive) { bridge.refresh(); delay(3000) }
                        }
                        Rive(file.value, viewModelInstance = vm, modifier = Modifier.fillMaxSize(), fit = Fit.Contain())
                        // Connected, the journal tab is the check-in. The script keeps its own
                        // card down in that mode, and every way out goes back through the script.
                        if (bridge.connected && bridge.mode == 2) {
                            CheckInPanel(
                                bridge,
                                onAcknowledge = { items -> scope.launch { bridge.acknowledge(items) } },
                                onDecide = { item, decision -> scope.launch { bridge.decide(item, decision) } },
                                modifier = Modifier.align(Alignment.CenterEnd),
                            )
                        }
                    }
                }
            }
        }
    }
}
