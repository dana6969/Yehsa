package com.dana6969.axi0net.blepeer

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

// Nearby: Yehsa phone to Yehsa phone over Bluetooth LE. Off until the person turns Nearby on.
//
// Peripheral role: one GATT service (the Yehsa mesh service UUID) with one write-only "frame"
// characteristic, advertised by service UUID only (no device name, no identity, no key). Incoming
// writes are handed to JavaScript as text frames. They are pieces of an already end-to-end sealed
// Online event; this module never sees plaintext or keys, and never decides who a frame is for.
//
// Central role, only while sending: scan for that service for a few seconds, connect to up to four
// Yehsa phones, write the frames, disconnect. Nothing else is scanned for, nothing is read from
// other devices, and no other device's services are written. Not a jammer, not a tracker.
class BlePeerModule : Module() {
  companion object {
    val SERVICE: UUID = UUID.fromString("59454853-4100-4d45-5348-000000000001")
    val FRAME: UUID = UUID.fromString("59454853-4100-4d45-5348-000000000003")
    const val EVENT_FRAME = "onFrame"
    const val EVENT_STATE = "onState"
    const val MAX_FRAME_BYTES = 512
    const val MAX_PEERS = 4
    const val MAX_FRAMES_PER_MINUTE = 600
  }

  private var server: BluetoothGattServer? = null
  @Volatile private var advertising = false
  @Volatile private var lastError: String? = null
  private var pendingStart: Promise? = null
  private val prepared = ConcurrentHashMap<String, ByteArrayOutputStream>()
  private val budget = ConcurrentHashMap<String, LongArray>()
  private val sending = AtomicBoolean(false)
  private val worker = Executors.newSingleThreadExecutor()

  private fun context(): Context? = appContext.reactContext

  private fun manager(): BluetoothManager? =
    context()?.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager

  private fun adapter(): BluetoothAdapter? = manager()?.adapter

  private fun granted(name: String): Boolean {
    val ctx = context() ?: return false
    return ctx.checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED
  }

  private fun permissionsOk(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    return granted(Manifest.permission.BLUETOOTH_ADVERTISE) &&
      granted(Manifest.permission.BLUETOOTH_CONNECT) &&
      granted(Manifest.permission.BLUETOOTH_SCAN)
  }

  private fun peerId(address: String?): String {
    val digest = MessageDigest.getInstance("SHA-256").digest((address ?: "").toByteArray(Charsets.UTF_8))
    return digest.take(6).joinToString("") { "%02x".format(it) }
  }

  private fun stateMap(): Map<String, Any?> {
    val ctx = context()
    val le = ctx?.packageManager?.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE) == true
    val a = adapter()
    val on = try { a?.isEnabled == true } catch (e: SecurityException) { false }
    val canAdvertise = try { on && a?.bluetoothLeAdvertiser != null } catch (e: SecurityException) { false }
    return mapOf(
      "supported" to (le && a != null),
      "adapterOn" to on,
      "advertiseSupported" to canAdvertise,
      "permissions" to permissionsOk(),
      "running" to (server != null && advertising),
      "lastError" to lastError
    )
  }

  private fun emitState() {
    sendEvent(EVENT_STATE, stateMap())
  }

  // Simple per-peer flood guard: a phone that writes more than this per minute is ignored.
  private fun allow(id: String): Boolean {
    val now = SystemClock.elapsedRealtime()
    val slot = budget.getOrPut(id) { longArrayOf(now, 0) }
    synchronized(slot) {
      if (now - slot[0] > 60_000) {
        slot[0] = now
        slot[1] = 0
      }
      slot[1] += 1
      return slot[1] <= MAX_FRAMES_PER_MINUTE
    }
  }

  private fun deliver(device: BluetoothDevice, bytes: ByteArray) {
    if (bytes.isEmpty() || bytes.size > MAX_FRAME_BYTES) return
    val id = peerId(device.address)
    if (!allow(id)) return
    sendEvent(EVENT_FRAME, mapOf("data" to String(bytes, Charsets.UTF_8), "peer" to id))
  }

  private val serverCallback = object : BluetoothGattServerCallback() {
    override fun onServiceAdded(status: Int, service: BluetoothGattService?) {
      if (status != BluetoothGatt.GATT_SUCCESS) {
        finishStart(false, "The Bluetooth service could not be opened (code $status). Turn Bluetooth off and on, then try again.")
        return
      }
      startAdvertising()
    }

    override fun onConnectionStateChange(device: BluetoothDevice?, status: Int, newState: Int) {
      if (newState == BluetoothProfile.STATE_DISCONNECTED && device != null) prepared.remove(device.address)
    }

    override fun onCharacteristicWriteRequest(
      device: BluetoothDevice,
      requestId: Int,
      characteristic: BluetoothGattCharacteristic,
      preparedWrite: Boolean,
      responseNeeded: Boolean,
      offset: Int,
      value: ByteArray?
    ) {
      val s = server
      if (characteristic.uuid != FRAME || value == null) {
        try { if (responseNeeded) s?.sendResponse(device, requestId, BluetoothGatt.GATT_WRITE_NOT_PERMITTED, offset, null) } catch (e: SecurityException) {}
        return
      }
      var ok = true
      if (preparedWrite) {
        val buffer = prepared.getOrPut(device.address) { ByteArrayOutputStream() }
        if (offset != buffer.size() || buffer.size() + value.size > MAX_FRAME_BYTES) ok = false else buffer.write(value)
      } else if (value.size > MAX_FRAME_BYTES || offset != 0) {
        ok = false
      } else {
        deliver(device, value)
      }
      try {
        if (responseNeeded) {
          s?.sendResponse(device, requestId, if (ok) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_INVALID_ATTRIBUTE_LENGTH, offset, if (ok) value else null)
        }
      } catch (e: SecurityException) {}
    }

    override fun onExecuteWrite(device: BluetoothDevice, requestId: Int, execute: Boolean) {
      val buffer = prepared.remove(device.address)
      if (execute && buffer != null) deliver(device, buffer.toByteArray())
      try { server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null) } catch (e: SecurityException) {}
    }
  }

  private val advertiseCallback = object : AdvertiseCallback() {
    override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
      advertising = true
      lastError = null
      finishStart(true, null)
    }

    override fun onStartFailure(errorCode: Int) {
      advertising = false
      val why = when (errorCode) {
        ADVERTISE_FAILED_FEATURE_UNSUPPORTED -> "This phone cannot advertise over Bluetooth LE, so other phones cannot find it. It can still send to phones that can."
        ADVERTISE_FAILED_TOO_MANY_ADVERTISERS -> "Too many apps are advertising over Bluetooth. Close other Bluetooth apps and try again."
        ADVERTISE_FAILED_ALREADY_STARTED -> null
        else -> "Bluetooth advertising did not start (code $errorCode). Turn Bluetooth off and on, then try again."
      }
      if (why == null) {
        advertising = true
        finishStart(true, null)
      } else {
        finishStart(false, why)
      }
    }
  }

  private fun finishStart(ok: Boolean, reason: String?) {
    if (!ok) lastError = reason
    val p = pendingStart
    pendingStart = null
    p?.resolve(mapOf("ok" to ok, "reason" to reason))
    emitState()
  }

  private fun startAdvertising() {
    val adv = try { adapter()?.bluetoothLeAdvertiser } catch (e: SecurityException) { null }
    if (adv == null) {
      finishStart(false, "This phone cannot advertise over Bluetooth LE, so other phones cannot find it. It can still send to phones that can.")
      return
    }
    val settings = AdvertiseSettings.Builder()
      .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
      .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
      .setConnectable(true)
      .setTimeout(0)
      .build()
    val data = AdvertiseData.Builder()
      .setIncludeDeviceName(false)
      .setIncludeTxPowerLevel(false)
      .addServiceUuid(ParcelUuid(SERVICE))
      .build()
    try {
      adv.startAdvertising(settings, data, advertiseCallback)
    } catch (e: SecurityException) {
      finishStart(false, "Yehsa is not allowed to use Nearby devices. Allow it in Android Settings, Apps, Yehsa, Permissions.")
    }
  }

  private fun stopAll() {
    try { adapter()?.bluetoothLeAdvertiser?.stopAdvertising(advertiseCallback) } catch (e: Exception) {}
    advertising = false
    try { server?.close() } catch (e: Exception) {}
    server = null
    prepared.clear()
    val p = pendingStart
    pendingStart = null
    p?.resolve(mapOf("ok" to false, "reason" to "Nearby was turned off."))
  }

  // ---- Central role, used only while sending. ----

  private fun scanForPeers(scanMs: Long): List<BluetoothDevice> {
    val scanner = try { adapter()?.bluetoothLeScanner } catch (e: SecurityException) { null } ?: return emptyList()
    val found = LinkedHashMap<String, BluetoothDevice>()
    val callback = object : ScanCallback() {
      override fun onScanResult(callbackType: Int, result: ScanResult?) {
        val device = result?.device ?: return
        synchronized(found) { if (found.size < MAX_PEERS) found.putIfAbsent(device.address, device) }
      }

      override fun onBatchScanResults(results: MutableList<ScanResult>?) {
        results?.forEach { onScanResult(0, it) }
      }
    }
    val filters = listOf(ScanFilter.Builder().setServiceUuid(ParcelUuid(SERVICE)).build())
    val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
    try {
      scanner.startScan(filters, settings, callback)
    } catch (e: SecurityException) {
      return emptyList()
    }
    val until = SystemClock.elapsedRealtime() + scanMs
    while (SystemClock.elapsedRealtime() < until) {
      val full = synchronized(found) { found.size >= MAX_PEERS }
      if (full) break
      Thread.sleep(150)
    }
    try { scanner.stopScan(callback) } catch (e: Exception) {}
    return synchronized(found) { found.values.toList() }
  }

  private sealed class Step {
    data class Connected(val up: Boolean) : Step()
    data class Mtu(val ok: Boolean) : Step()
    data class Services(val ok: Boolean) : Step()
    data class Wrote(val ok: Boolean) : Step()
  }

  private inline fun <reified T : Step> await(queue: LinkedBlockingQueue<Step>, ms: Long): T? {
    val until = SystemClock.elapsedRealtime() + ms
    while (true) {
      val left = until - SystemClock.elapsedRealtime()
      if (left <= 0) return null
      val step = queue.poll(left, TimeUnit.MILLISECONDS) ?: return null
      if (step is T) return step
      if (step is Step.Connected && !step.up) return null
    }
  }

  @Suppress("DEPRECATION")
  private fun writeFrame(gatt: BluetoothGatt, ch: BluetoothGattCharacteristic, bytes: ByteArray): Boolean {
    return if (Build.VERSION.SDK_INT >= 33) {
      gatt.writeCharacteristic(ch, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothGatt.GATT_SUCCESS
    } else {
      ch.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
      ch.value = bytes
      gatt.writeCharacteristic(ch)
    }
  }

  // Returns true when every frame was acknowledged by the other phone's Yehsa service.
  private fun sendTo(device: BluetoothDevice, frames: List<ByteArray>): Boolean {
    val ctx = context() ?: return false
    val queue = LinkedBlockingQueue<Step>()
    val callback = object : BluetoothGattCallback() {
      override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
        queue.offer(Step.Connected(newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS))
      }
      override fun onMtuChanged(gatt: BluetoothGatt, mtu: Int, status: Int) {
        queue.offer(Step.Mtu(status == BluetoothGatt.GATT_SUCCESS))
      }
      override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
        queue.offer(Step.Services(status == BluetoothGatt.GATT_SUCCESS))
      }
      override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
        queue.offer(Step.Wrote(status == BluetoothGatt.GATT_SUCCESS))
      }
    }
    var gatt: BluetoothGatt? = null
    try {
      gatt = device.connectGatt(ctx, false, callback, BluetoothDevice.TRANSPORT_LE) ?: return false
      if (await<Step.Connected>(queue, 10_000)?.up != true) return false
      if (gatt.requestMtu(247)) await<Step.Mtu>(queue, 4_000)
      if (!gatt.discoverServices()) return false
      if (await<Step.Services>(queue, 8_000)?.ok != true) return false
      val ch = gatt.getService(SERVICE)?.getCharacteristic(FRAME) ?: return false
      for (frame in frames) {
        if (!writeFrame(gatt, ch, frame)) return false
        if (await<Step.Wrote>(queue, 6_000)?.ok != true) return false
      }
      return true
    } catch (e: SecurityException) {
      return false
    } catch (e: InterruptedException) {
      return false
    } finally {
      try { gatt?.disconnect() } catch (e: Exception) {}
      try { gatt?.close() } catch (e: Exception) {}
    }
  }

  override fun definition() = ModuleDefinition {
    Name("YehsaBlePeer")
    Events(EVENT_FRAME, EVENT_STATE)

    Function("state") { stateMap() }

    AsyncFunction("start") { promise: Promise ->
      val st = stateMap()
      when {
        st["supported"] != true -> { promise.resolve(mapOf("ok" to false, "reason" to "This phone has no Bluetooth LE.")); return@AsyncFunction }
        st["permissions"] != true -> { promise.resolve(mapOf("ok" to false, "reason" to "Yehsa is not allowed to use Nearby devices. Allow it when asked, or in Android Settings, Apps, Yehsa, Permissions.")); return@AsyncFunction }
        st["adapterOn"] != true -> { promise.resolve(mapOf("ok" to false, "reason" to "Bluetooth is off. Turn it on in the quick settings, then turn on Nearby again.")); return@AsyncFunction }
      }
      if (server != null && advertising) { promise.resolve(mapOf("ok" to true, "reason" to null)); return@AsyncFunction }
      stopAll()
      val opened = try { manager()?.openGattServer(context(), serverCallback) } catch (e: SecurityException) { null }
      if (opened == null) {
        lastError = "The Bluetooth service could not be opened. Turn Bluetooth off and on, then try again."
        promise.resolve(mapOf("ok" to false, "reason" to lastError))
        return@AsyncFunction
      }
      server = opened
      val service = BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY)
      service.addCharacteristic(BluetoothGattCharacteristic(FRAME, BluetoothGattCharacteristic.PROPERTY_WRITE, BluetoothGattCharacteristic.PERMISSION_WRITE))
      pendingStart = promise
      val added = try { opened.addService(service) } catch (e: SecurityException) { false }
      if (!added) finishStart(false, "The Bluetooth service could not be opened. Turn Bluetooth off and on, then try again.")
    }

    AsyncFunction("stop") {
      stopAll()
      emitState()
      true
    }

    // frames: text pieces of sealed events. Returns { peers, delivered, reason }.
    AsyncFunction("send") { frames: List<String>, scanMs: Int, promise: Promise ->
      if (!permissionsOk()) { promise.resolve(mapOf("peers" to 0, "delivered" to 0, "reason" to "permission")); return@AsyncFunction }
      if (!sending.compareAndSet(false, true)) { promise.resolve(mapOf("peers" to 0, "delivered" to 0, "reason" to "busy")); return@AsyncFunction }
      worker.execute {
        try {
          val bytes = frames.map { it.toByteArray(Charsets.UTF_8) }
          if (bytes.isEmpty() || bytes.any { it.isEmpty() || it.size > MAX_FRAME_BYTES }) {
            promise.resolve(mapOf("peers" to 0, "delivered" to 0, "reason" to "bad-frame"))
            return@execute
          }
          val peers = scanForPeers(scanMs.toLong().coerceIn(2_000, 15_000))
          var delivered = 0
          for (device in peers) if (sendTo(device, bytes)) delivered += 1
          promise.resolve(mapOf("peers" to peers.size, "delivered" to delivered, "reason" to if (peers.isEmpty()) "no-peers" else null))
        } catch (e: Exception) {
          promise.resolve(mapOf("peers" to 0, "delivered" to 0, "reason" to "error"))
        } finally {
          sending.set(false)
        }
      }
    }

    OnDestroy { stopAll() }
  }
}
