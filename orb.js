#!/usr/bin/env node
let { checkConnection, delay, execute, processAdminCommand, PYTHON_EXECUTABLE, restartOrbitron} = require('./lib')
let { fixExternalWifi } = require('./external_wifi.js')
const { pullAndRestart, timeUntilHour } = require('./gitupdate')
const WebSocket = require('ws')
const fs = require('fs')
const process = require('process')
const { spawn, execSync } = require('child_process')
const os = require('os')
const zlib = require('zlib')
const { v4: uuid } = require('uuid')
const homedir = os.homedir()

fixExternalWifi()


const NO_TIMEOUT = process.argv.includes('-t')
let tempOrbIDs = []

// Kill any orphaned main.py processes left over from a previous Node crash.
// Run ONCE at process startup, before any engine is spawned — never per-orb,
// otherwise spinning up a second orb (e.g. a temp /view orb on the relay) would
// kill the already-running orbs' engines too.
try { execSync(`pkill -KILL -f "${__dirname}/main.py"`) } catch(e) {}



const PM2_LOG_DIR = "/root/.pm2/logs"

// Returns the log `rotationsBack` rotations behind the live one (0 = live).
// pm2-logrotate names rotated files `startscript-<stream>__<timestamp>.log`, where the
// timestamp is whenever rotation actually ran, so we list the directory and order by
// mtime rather than trying to reconstruct a filename.
async function readRotatedLog(stream, rotationsBack) {
  if (stream != "out" && stream != "error") {
    return `Unknown log stream: ${stream}`
  }
  try {
    if (rotationsBack <= 0) {
      return (await fs.promises.readFile(`${PM2_LOG_DIR}/startscript-${stream}.log`)).toString()
    }
    let prefix = `startscript-${stream}__`
    let names = (await fs.promises.readdir(PM2_LOG_DIR))
      .filter(name => name.startsWith(prefix) && (name.endsWith(".log") || name.endsWith(".log.gz")))
    let rotations = []
    for (let name of names) {
      let stats = await fs.promises.stat(`${PM2_LOG_DIR}/${name}`)
      rotations.push({ name, mtime: stats.mtimeMs })
    }
    rotations.sort((a, b) => b.mtime - a.mtime)

    let rotation = rotations[rotationsBack - 1]
    if (!rotation) {
      return `No rotated log that far back (${rotations.length} available)`
    }
    let contents = await fs.promises.readFile(`${PM2_LOG_DIR}/${rotation.name}`)
    if (rotation.name.endsWith(".gz")) {
      contents = zlib.gunzipSync(contents)
    }
    return `=== ${rotation.name} ===\n` + contents.toString()
  } catch (error) {
    return `Could not read log: ${error.message}`
  }
}

function startOrb(config) {
if (tempOrbIDs.includes(config.ORB_ID)) {
  return
}
tempOrbIDs.push(config.ORB_ID)

let intervals = []
let setInterval = (...args) => {
  intervals.push(global.setInterval(...args))
}

config.PIXELS = config.PIXELS || "rhombicosidodecahedron"
if (config.PIXELS.startsWith("/pixels/"))
  config.PIXELS = config.PIXELS.slice(8)
if (config.PIXELS.endsWith(".json"))
  config.PIXELS = config.PIXELS.slice(0, config.PIXELS.length - 5)
if (!config.PIXELS.includes("/"))
  config.PIXELS = config.PIXELS + "/" + config.PIXELS
config.PIXELS_FILE = `/pixels/${config.PIXELS}.json`

// let orbEmulatorBroadcast = () => {}
let emulator 
if(config.HAS_EMULATION){
  let { Emulator } = require('./emulation.js')
  emulator = new Emulator(config)
  // orbEmulatorBroadcast = require('./emulator.js').orbEmulatorBroadcast
}
// Cloud save
async function backupLoop() {
  while (true) {
    // await delay(10000)
    await delay(timeUntilHour(0))
    await saveBackup()
  }
}
backupLoop()

async function saveBackup(nameOverride) {
  let savedPrefFileNames = []
  try {
    savedPrefFileNames = await fs.promises.readdir("savedprefs")
  } catch(_) {}
  let savedPrefs = {}
  for (let fileName of savedPrefFileNames) {
    savedPrefs[fileName] = (await fs.promises.readFile("savedprefs/" + fileName)).toString()
  }
  let backup = {
    nameOverride,
    savedPrefs,
    config: (await fs.promises.readFile("config.js")).toString(),
  }
  try {
    backup.timingprefs = (await fs.promises.readFile("timingprefs.json")).toString()
  } catch(_) {}
  if (!backup.timingprefs || backup.timingprefs.match(/"useTimer"\:\s*false,/)) {
    try {
      backup.prefs = (await fs.promises.readFile("prefs.json")).toString()
    } catch(_) {}
  }
  try {
    await orbToRelaySocket.send(JSON.stringify({ backup }))
    console.log("Sent backup to server")
  } catch(e) {
    console.log("Error sending backup to server:", e)
  }
}


let orbToRelaySocket = null

function connectOrbToRelay(){
  try {
    let relayDomain = config.RELAY_HOST || (config.DEV_MODE ? "0.0.0.0" : "my.lumatron.art")
    let relayProtocol = config.DEV_MODE && !config.RELAY_HOST ? "ws" : "wss"
    let relayURL = `${relayProtocol}://${relayDomain}:7777/relay/${config.ORB_ID}`
    orbToRelaySocket = new WebSocket.WebSocket(relayURL, { handshakeTimeout: 15e3 })
    orbToRelaySocket.createdAt = Date.now()
    orbToRelaySocket.lastPingReceived = Date.now()
    const socket = orbToRelaySocket

    socket.on("open", () => {
      console.log("Connected to relay")
      // Send over config w/o secret on socket connection
      let configCopy = { ...config }
      delete configCopy.ORB_KEY
      delete configCopy.httpsOptions
      let message = {
        type: "info",
        config: configCopy
      }
      try {
        socket.send(JSON.stringify(message))
      } catch(e) {
        console.log("Error sending config to relay", e, message)
      }
    })

    socket.on('message', async (data, isBinary) => {
      displayText("")
      if(!isBinary){
        data = data.toString().trim()
      }      
      if(data == "PING"){
        socket.lastPingReceived = Date.now()
        return
      }
      if(data == "HAS_UPDATE") {
        console.log("Received notice of git update.")
        if (config.CONTINUOUS_INTEGRATION) {
          pullAndRestart()
        }
        return
      }

      data = JSON.parse(data)

      if (data.type == "liveClients") {
        for (let clientConnection of Object.values(clientConnections)) {
          if (!data.clientIDs.includes(clientConnection.id)) {
            clientConnection.close()
          }
        }
        return
      }

      if (data.type == "restoreFromBackup") {
        let promises = []
        let backup = data.backup
        promises.push(fs.promises.writeFile("config.js", backup.config))
        if (backup.timingprefs) {
          promises.push(fs.promises.writeFile("timingprefs.json", backup.timingprefs))
        }
        if (backup.prefs) {
          promises.push(fs.promises.writeFile("prefs.json", backup.prefs))
        }

        await fs.promises.rm("savedprefs", { recursive: true })
        await fs.promises.mkdir("savedprefs")
        for (let name in backup.savedPrefs) {
          promises.push(fs.promises.writeFile("savedprefs/" + name, backup.savedPrefs[name]))
        }
        await Promise.all(promises)
        restartOrbitron()
        return
      }

      // Admin command
      if (data.type == "admin") {
        let messageID = data.hash
        let command = await processAdminCommand(data)
        if (!command) return

        let returnData = "OK"
        if (command.type == "python") {
          python_process.stdin.write(JSON.stringify(command.content) + "\n", "utf8")
        }
        if (command.type == "run") {
          returnData = await execute(command.command, true)
        }
        if (command.type == "restart") {
          restartOrbitron()
        }
        if (command.type == "clearwifi") {
          await execute(`nmcli -t -f DEVICE,TYPE device status | grep ':wifi' | cut -d: -f1 | xargs -I{} nmcli device disconnect {} 2>/dev/null; true`)
          await execute(`nmcli -t -f NAME,TYPE connection show | grep ':802-11-wireless' | cut -d: -f1 | grep -v '^OrbHotspot$' | while IFS= read -r n; do nmcli connection delete "$n"; done`)
          restartOrbitron()
        }
        if (command.type == "getconfig") {
          returnData = (await fs.promises.readFile("config.js")).toString()
        }
        if (command.type == "getprefs") {
          try {
            returnData = (await fs.promises.readFile("prefs.json")).toString()
          } catch (_) {
            returnData = "NO pref.json FILE EXISTS"
          }
        }
        if (command.type == "gettimingprefs") {
          try {
            returnData = (await fs.promises.readFile("timingprefs.json")).toString()
          } catch (_) {
            returnData = "NO timingprefs.json FILE EXISTS"
          }
        }
        if (command.type == "geterror") {
          if (config.DEV_MODE) {
            returnData = "no pm2 running"
          } else {
            try {
              returnData = (await fs.promises.readFile(`${PM2_LOG_DIR}/startscript-error.log`)).toString()
            } catch (_) {
              returnData = "NO startscript-error.log FILE EXISTS"
            }
          }
        }
        if (command.type == "getlog") {
          // command.daysAgo is really "how many rotations back": 0 is the live log, 1 the
          // most recently rotated one, and so on. pm2-logrotate timestamps a rotated file
          // with the moment rotation actually happened, which is not midnight whenever the
          // orb was powered off or the log outgrew max_size, so the name can't be guessed.
          returnData = await readRotatedLog(command.stream || "out", command.daysAgo || 0)
        }
        if (command.type == "ip") {
          let interfaces = require('os').networkInterfaces();
          for (var devName in interfaces) {
            var iface = interfaces[devName]
            for (var i = 0; i < iface.length; i++) {
              var alias = iface[i]
              if (alias.family === 'IPv4' && alias.address !== '127.0.0.1' && !alias.internal) {
                returnData = alias.address
                break
              }
            }
          }
        }
        if (command.type == "version") {
          returnData = (await execute("git rev-list --count HEAD")).trim()
        }
        if (command.type == "setconfig") {
          let match = command.data.match(/\s*module\.exports\s*=(.*)/s)
          if (!match) return
          let configObject = eval("(" + match[1] + ")")
          if (!configObject.ORB_ID) return
          await fs.promises.writeFile("config.js", command.data)
          if (!command.dontRestart) {
            restartOrbitron()
          }
        }
        if (command.type == "setprefs") {
          try {
            JSON.parse(command.data)
            await fs.promises.writeFile("prefs.json", command.data)
            if (!command.dontRestart) {
              restartOrbitron()
            }
          } catch(_) {
            console.log("Couldn't parse pref to save: ", command.data)
          }
        }
        if (command.type == "settimingprefs") {
          try {
            JSON.parse(command.data)
            await fs.promises.writeFile("timingprefs.json", command.data)
            if (!command.dontRestart) {
              restartOrbitron()
            }
          } catch(_) {
            console.log("Couldn't parse timingpref to save: ", command.data)
          }
        }

        if (command.type == "manualBackup") {
          await saveBackup(command.nameOverride)
        }
        socket.send(JSON.stringify({
          messageID,
          data: returnData,
        }))
        return
      }

      // Actual Client message
      let clientID = data.clientID
      let clientConnection = getClientConnection(clientID)
      if(!clientConnection && !data.closed){
        clientConnection = createClientConnection(clientID, socket, data.observer)
      }
      if(clientConnection) {
        clientConnection.setSocket(socket)
        if(data.closed){
          clientConnection.close()
        } else {
          if (!isClientValid(clientID)) {
            generateCode()
            let success = tryValidation(clientID, data.message)
            if (!success) {
              try {
                let content = JSON.parse(data.message)
                if (content.loginCode !== undefined) {
                  socket.send(JSON.stringify({ clientID, message: JSON.stringify({ invalidLogin: true }) }))
                }
              } catch(_) {}
              return
            }
          }
          clientConnection.processMessage(data.message)
        }
      }
    })
    socket.on('close', (code) => {
      console.log("Relay socket closed with code", code)
      if (orbToRelaySocket === socket) orbToRelaySocket = null
    })
    socket.on('error', (e) => {
      console.log("Orb to relay socket error", e)
      socket.close()
    })
  } catch(e) {
    console.log("Error connecting to relay:", e)
    orbToRelaySocket = null
  }
}

let validClients = {}
let loginCode = ""
let loginExpiration = 0
let turnOffDisplayTimeout = null
let DURATION = 60*1000 // 1 minute
function generateCode() {
  if (Date.now() > loginExpiration) {
    loginCode = Math.floor(Math.random() * 10000)
  }
  loginExpiration = Date.now() + DURATION
  loginCodeText = loginCode.toString().padStart(4, '0')
  displayText(loginCodeText, 1)
  if (turnOffDisplayTimeout) {
    clearTimeout(turnOffDisplayTimeout)
  }
  turnOffDisplayTimeout = setTimeout(() => {
    displayText("", 1)
    turnOffDisplayTimeout = null
  }, DURATION)
}
function isClientValid(clientID) {
  if (!config.REQUIRES_LOGIN) return true
  if (!validClients[clientID]) return false
  if (Date.now() > validClients[clientID]) return false
  revalidate(clientID)
  return true
}
function tryValidation(clientID, message) {
  try {
    let content = JSON.parse(message)
    if (Date.now() < loginExpiration &&
        parseInt(content.loginCode) == loginCode) {
      revalidate(clientID)
      displayText("", 1)
      return true
    }
  } catch(_) {
    // Pass
  }
  return false
}
function revalidate(clientID) {
  validClients[clientID] = Date.now() + 60*60*1000
}

async function relayUpkeep() {
  for (let id in validClients) {
    if (validClients[id] < Date.now()) delete validClients[id]
  }
  if(orbToRelaySocket) return
  let connected = await checkConnection()
  if(connected){
    connectOrbToRelay()
  }
}
if(!config.IS_RELAY || config.HAS_EMULATION){
  setInterval(relayUpkeep, 5e3)
}

// terminate() rather than close(): close() waits up to 30s for a closing handshake
// that can't arrive over a dead link, and relayUpkeep won't reconnect until this is null.
function dropRelaySocket(socket, reason) {
  console.log("Dropping relay socket:", reason)
  if (orbToRelaySocket === socket) orbToRelaySocket = null
  socket.terminate()
}

function orbPingHandler() {
  const socket = orbToRelaySocket
  if (!socket) return
  if (socket.readyState === WebSocket.OPEN) {
    socket.send("PING")
    if (Date.now() - socket.lastPingReceived > 30 * 1000) {
      dropRelaySocket(socket, "no PING from relay in 30s")
    }
  } else if (Date.now() - socket.createdAt > 30 * 1000) {
    // Never reached OPEN (or stuck closing); without this relayUpkeep would never retry
    dropRelaySocket(socket, `stuck in readyState ${socket.readyState}`)
  }
}
setInterval(orbPingHandler, 3000)

// Class that handles connections between client and orb
const clientConnections = {}
function getClientConnection(clientID) {
  return clientConnections[clientID]
}
function createClientConnection(clientID, socket, isObserver){
  if(!clientConnections[clientID]) {
    let clientConnection = new ClientConnection(clientID)
    clientConnection.on("close", () => {
      delete clientConnections[clientID]
    })
    clientConnection.setSocket(socket)
    if(isObserver){
      bindObserver(clientConnection)
    } else {
      bindPlayer(clientConnection)
    }
    clientConnections[clientID] = clientConnection
  }
  return clientConnections[clientID]
}
class ClientConnection {
  constructor(id) {
    this.id = id
    this.callbacks = {}
    this.latestMessage = 0
    this.socket = null
    // used by business logic
    this.pid = null
    this.lastActivityTime = null
    this.timeout = 10 * 1000
  }

  setSocket(socket){
    this.socket = socket
  }

  processMessage(data) {
    try {
      if (data == "ECHO") {
        this.send("ECHO")
        return
      }
      if (data == "RESYNC") {
        // Controller detected a STATE_HASH mismatch — send the latest state
        // to just this peer. Fresh timestamp so the dedup check lets it through.
        if (state) {
          let msg = {...state, timestamp: preciseTime()}
          if (this.pid !== undefined) msg.self = this.pid
          this.send(JSON.stringify(msg))
        }
        return
      }

      let content = JSON.parse(data)
      if(content.timestamp > this.latestMessage){
        this.latestMessage = content.timestamp
        if(this.callbacks.message){
          this.callbacks.message.forEach(callback => {
            callback(content)
          });
        }
      }
    } catch(e) {
      console.log("Error processing message", e)
    }
  }

  // functions used by business logic
  on(e, callback) {
    if(!this.callbacks[e]){
      this.callbacks[e] = []
    }
    this.callbacks[e].push(callback)
  }

  send(message) {
    if (!isClientValid(this.id)) {
      message = JSON.stringify({ mustLogin: true })
    }
    message = { clientID: this.id, message }
    try {
      this.socket.send(JSON.stringify(message))
    } catch(e) {
      console.log("Error sending to client", e, this.id)
    }
  }

  close() {
    if(this.callbacks.close){
      this.callbacks.close.forEach((callback)=>callback())
    }
  }
}





// ---Game Related Code---

function bindPlayer(socket) {
  if(connectionQueue.includes(socket) || Object.values(connections).includes(socket)){
    return
  }
  connectionQueue.push(socket)
  bindDataEvents(socket)
  upkeep() // Will claim player if available
}

// Observers receive state and can change prefs, but never occupy a player slot.
// Since they have no pid, bindDataEvents never stamps `self` on their messages,
// so the python side ignores any player commands they send.
function bindObserver(peer) {
  if(observers.includes(peer)){
    return
  }
  observers.push(peer)
  bindDataEvents(peer)
  if(state){
    peer.send(JSON.stringify({...state, timestamp: preciseTime()}))
  }
}

function bindDataEvents(peer) {
  peer.on('message', content => {
    if (typeof(peer.pid)==="number" && connections[peer.pid]) {
      content.self = peer.pid
    }
    peer.lastActivityTime = Date.now()
    if (config.LOG_INCOMING_MESSAGES) {
      let path = config.LOG_INCOMING_MESSAGES.split(".")
      let logContent = content
      for (let field of path) {
        if (logContent && typeof logContent == 'object' && logContent[field]) {
          logContent = logContent[field]
        } else {
          logContent = null
        }
      }
      if (logContent != null) {
        console.log(config.LOG_INCOMING_MESSAGES, logContent)
      }
    }
    python_process.stdin.write(JSON.stringify(content) + "\n", "utf8")
    if (["prefs", "clearPrefs", "loadPrefs", "advanceManualFade", "advanceCycle"].includes(content.type)) {
      shouldUpdateTetheree = true
    }
  })

  peer.on('close', () => {
    release = { self: peer.pid, type: "release" }
    python_process.stdin.write(JSON.stringify(release) + "\n", "utf8")
    if (typeof(peer.pid)==="number" && connections[peer.pid]) {
      delete connections[peer.pid]
    } else {
      connectionQueue = connectionQueue.filter(elem => elem !== peer)
    }
    observers.remove(peer)
  })
}

// TETHERED ORB
let tethereeSocket = null
let tetherClientID = uuid()
let shouldUpdateTetheree = true
let previousBroadcast = {}
function tether(broadcastMessage) {
  if (!config.TETHER_ORB_ID) return

  let update = {...broadcastMessage.prefs}
  update.useTimer = false
  delete update.schedule
  delete update.weeklySchedule

  if (!previousBroadcast.prefs ||
      broadcastMessage.currentPrefName != previousBroadcast.currentPrefName ||
      broadcastMessage.prefs.dimmer != previousBroadcast.prefs.dimmer) {
    shouldUpdateTetheree = true
  }
  previousBroadcast = broadcastMessage

  tryTetherAction(() => {
    shouldUpdateTetheree = false
    tethereeSocket.send(JSON.stringify({
      type: "prefs",
      update,
      timestamp: broadcastMessage.timestamp,
    }))
    console.log("Sending tether update")
  })
}
function createTether() {
  if (!config.TETHER_ORB_ID) return

  let relayDomain = config.RELAY_HOST || "my.lumatron.art"
  tethereeSocket = new WebSocket(`wss://${relayDomain}:7777/${config.TETHER_ORB_ID}/${tetherClientID}`)
  tethereeSocket.onclose = _ => {
    setTimeout(destroyTether)
  }
  tethereeSocket.onerror = event => {
    console.log("Tether socket error:",event)
    setTimeout(destroyTether)
  }
}
function destroyTether() {
  if(tethereeSocket) {
    try {
      tethereeSocket.close()
    } catch(e) {
      console.log("Error closing tether socket", e)
    }
    tethereeSocket = null
  }
}
function tryTetherAction(action) {
  if (!tethereeSocket || tethereeSocket.readyState === WebSocket.CLOSED) {
    try {
      createTether()
    } catch(e) {
      console.log(e)
    }
  } else if(shouldUpdateTetheree && tethereeSocket.readyState === WebSocket.OPEN) {
    try {
      action()
    } catch (error) {
      console.log(error)
      destroyTether()
      createTether()
    }
  }
}
if (config.TETHER_ORB_ID) {
  createTether()
  setInterval(() => {
    tryTetherAction(() => {
      tethereeSocket.send(JSON.stringify({
        type: "ping",
        timestamp: preciseTime(),
      }))
    })
  }, 10 * 1000)
  setInterval(() => {
    shouldUpdateTetheree = true
  }, 10 * 60 * 1000)
}


function upkeep() {
  if(!state) return
  // Check for stale players
  if (state.gameInfo && !NO_TIMEOUT) {
    for (let peer of Object.values(connections)) {
      let player = state.gameInfo.players[peer.pid]
      if (!player.isReady && !player.isPlaying &&
        Date.now() - peer.lastActivityTime > 60*1000) { // 60 seconds
        //console.log("Player timed out.",peer.pid,peer.lastActivityTime)
        peer.close()
      }
    }
  }

  let id = 0;
  for (let peer of [...connectionQueue]) {
    while (id < MAX_PLAYERS) {
      if (!connections[id]) {
        peer.pid=id
        peer.lastActivityTime = Date.now()
        connections[peer.pid] = peer
        claim = { self: peer.pid, type: "claim" }
        python_process.stdin.write(JSON.stringify(claim) + "\n", "utf8")
        connectionQueue = connectionQueue.filter(elem => elem !== peer)
        message = {...state}
        message.self = peer.pid
        peer.send(JSON.stringify(message))
        break;
      }
      id += 1;
    }
    if (id >= MAX_PLAYERS) {
      message = {...state}
      message.queuePosition = connectionQueue.indexOf(peer) + 1
      peer.send(JSON.stringify(message))
    }
  }
}

setInterval(upkeep, 1000)

let MAX_PLAYERS = 6
let connections = {}
let connectionQueue = []
let observers = []


// Communications with python script

state = null
let currentStateHash = '0'    // FNV-1a hex of last broadcast's stable state
let lastBroadcastMs = 0       // Date.now() at the last broadcast; suppresses heartbeat during rapid bursts (gameplay)
const STATE_HASH_INTERVAL_MS = 3000
const STATE_HASH_SUPPRESS_MS = 500  // skip heartbeat if a broadcast happened this recently

function fnv1a(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16)
}

lastMessageTimestamp = 0
lastMessageTimestampCount = 0
function preciseTime() {
  let t = Date.now()
  if(t != lastMessageTimestamp){
    lastMessageTimestamp = t
    lastMessageTimestampCount = 0
  }
  t = t + lastMessageTimestampCount * .001
  lastMessageTimestampCount += 1
  return t
}

function broadcast(baseMessage) {
  baseMessage.timestamp = preciseTime()
  tether(baseMessage)

  baseMessage.notimeout = NO_TIMEOUT

  // Hash the stable subset (excluding the transient timestamp and the
  // per-broadcast-clearing prefTimestamps). The controller compares this hash
  // against periodic STATE_HASH heartbeats to detect missed broadcasts.
  let stable = {...baseMessage}
  delete stable.timestamp
  delete stable.prefTimestamps
  currentStateHash = fnv1a(JSON.stringify(stable))
  baseMessage.stateHash = currentStateHash

  // Cache the state for new-peer onboarding (upkeep uses {...state} when
  // adding a peer). Strip timestamp so each onboarded peer gets a fresh one.
  let newState = {...baseMessage}
  delete newState.timestamp
  state = newState

  for (let id in connections) {
    baseMessage.self = parseInt(id)
    connections[id].send(JSON.stringify(baseMessage))
  }
  delete baseMessage.self
  for (let i = 0; i < connectionQueue.length; i++) {
    baseMessage.queuePosition = i + 1
    connectionQueue[i].send(JSON.stringify(baseMessage))
  }
  delete baseMessage.queuePosition
  // Observers have no player slot, so no self or queuePosition
  for (let peer of observers) {
    peer.send(JSON.stringify(baseMessage))
  }
  delete baseMessage.timestamp
  lastBroadcastMs = Date.now()
}

// Periodic STATE_HASH heartbeat so controllers can detect drift from missed
// broadcasts. Suppressed during rapid broadcast bursts (e.g. gameplay), since
// the broadcasts themselves are already syncing state.
setInterval(() => {
  if (Date.now() - lastBroadcastMs < STATE_HASH_SUPPRESS_MS) return
  let msg = "STATE_HASH:" + currentStateHash
  for (let id in connections) connections[id].send(msg)
  for (let peer of connectionQueue) peer.send(msg)
  for (let peer of observers) peer.send(msg)
}, STATE_HASH_INTERVAL_MS)

// Restart python if it stop sending updates
last_python_stdout = 0
setInterval(() => {
  if (last_python_stdout == 0) { // Ignore until at least one message has been received
    return
  }
  if (Date.now() - last_python_stdout > 5000) {
    console.log("Engine stopped outputting, attempting restart")
    restartEngine()
    last_python_stdout = 0
  }
}, 1000)


let env = {...process.env, CONFIG: JSON.stringify(config)}
let python_process = null
restartEngine()

let raw_pixels = null
let raw_json = null
function handleEngineOut(data) {
  last_python_stdout = Date.now()
  messages = data.toString().trim().split("\n")
  for(let message of messages){
    message = message.trim()
    if(!message) continue
    if (message.charAt(0) == "{") {
      raw_json = ""
    } else if(message.startsWith("raw_pixels=")) {
      raw_pixels = ""
      message = message.substr(11).trim()
    } else if(message.startsWith("touchall")) {
      for (let id in connections) {
        connections[id].lastActivityTime = Date.now()
      }
    } else if (message === "start_access_point") {
      if (startAccessPointHandler) startAccessPointHandler()
    } else if (raw_pixels === null && raw_json === null) {
      console.log("UNHANDLED STDOUT MESSAGE: `" + message + "`")
    }

    if (raw_json !== null) {
      raw_json += message
      if (raw_json.endsWith("}")) {
        try {
          broadcast(JSON.parse(raw_json))
          if (emulator) emulator.broadcast(raw_json)
        } catch(e) {
          console.log("broadcast error", e, raw_json)
        }
        raw_json = null
      }
    }

    if (raw_pixels !== null) {
      raw_pixels += message
      if (raw_pixels.endsWith(";")) {
        try {
          if (emulator) emulator.broadcast(require('./thirdparty/pako.min.js').deflate(raw_pixels.slice(0, -1)))
        } catch(e) {
          console.log("emulator broadcast error", e, raw_pixels)
        }
        raw_pixels = null
      }
    }
  }
}
function handleEngineErr(data) {
  message = data.toString().trim()
  if(message){
    // stderr is used for regular log messages from python
    console.log(message)
  }
}
function handleEngineException(err, origin) {
  console.log('Caught python exception: ', err, origin);
}

function restartEngine() {
  if (python_process) {
    python_process.kill('SIGKILL')
  }
  python_process = spawn(PYTHON_EXECUTABLE, ['-u', `${__dirname}/main.py`], {env})
  python_process.stdout.on('data', handleEngineOut)
  python_process.stderr.on('data', handleEngineErr)
  python_process.on('uncaughtException', handleEngineException)
}

function handleParentKill() {
  if(python_process){
    python_process.kill('SIGKILL')
  }
  console.log("GOT KILL SIGNAL")
  process.exit()
}

process.addListener('SIGINT', handleParentKill)
process.addListener('SIGTERM', handleParentKill)
process.addListener('SIGHUP', handleParentKill)

function cleanupTempOrb() {
  if (Object.keys(emulator.orbEmulatorConnections).length > 0) return

  emulator.destroy()
  process.removeListener('SIGINT', handleParentKill)
  process.removeListener('SIGTERM', handleParentKill)
  process.removeListener('SIGHUP', handleParentKill)
  python_process.kill('SIGKILL')

  if (orbToRelaySocket) {
    orbToRelaySocket.close()
  }
  for (let interval of intervals) {
    clearInterval(interval)
  }
  tempOrbIDs.remove(config.ORB_ID)
}
if (config.TEMP_ORB) {
  setInterval(cleanupTempOrb, 60 * 1000)
}

_sendToPython = function(message) {
  python_process.stdin.write(JSON.stringify(message) + "\n", "utf8")
}
}

let priorityToCurrentText = {}
function sendToPython(message) {
  if (_sendToPython) _sendToPython(message)
}

// Done to pierce through the closure. Should only be used if there is only one orb.
function displayText(text, priority) {
  priority = priority || 0
  if (text == priorityToCurrentText[priority]) return
  priorityToCurrentText[priority] = text
  sendToPython({ type: "text", text, priority })
}

let startAccessPointHandler = null
function registerAccessPointHandler(handler) {
  startAccessPointHandler = handler
}

module.exports = {
  displayText, sendToPython, startOrb, registerAccessPointHandler,
}
