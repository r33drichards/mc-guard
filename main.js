/**
 * This bot example shows the basic usage of the mineflayer-pvp plugin for guarding a defined area from nearby mobs.
 */


const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const pvp = require('mineflayer-pvp').plugin
const armorManager = require("mineflayer-armor-manager");
const autoEat = require('mineflayer-auto-eat')
const fs = require('fs')



const bot = mineflayer.createBot({
  host: process.env.BOT_HOST || 'centerbeam.proxy.rlwy.net',
  port: process.env.BOT_PORT || 40387,
  username: process.env.BOT_USERNAME || 'guard',
  password: process.env.BOT_PASSWORD || 'qwerty123'
})


bot.once("spawn", () => {
  bot.loadPlugin(pathfinder)
  bot.loadPlugin(pvp)
  bot.loadPlugin(armorManager);
  bot.loadPlugin(autoEat.loader)

  // Enable auto-eat with rotten flesh included
  bot.autoEat.options = {
    priority: 'foodPoints',
    bannedFood: [] // Don't ban any food, including rotten flesh
  }
  bot.autoEat.enableAuto()
  bot.armorManager.equipAll()

  // Load and resume guard position if it exists, otherwise guard current position
  const savedPos = loadGuardState()
  if (savedPos) {
    console.log('Resuming guarding at saved position...')
    guardArea(savedPos)
  } else {
    console.log('No saved position, guarding current spawn location...')
    guardArea(bot.entity.position.clone())
  }
});
let guardPos = null
let bedClaimed = false
let sleepMode = false
let currentBed = null
let hermesCheckInterval = null

// Save guard position to disk
function saveGuardState() {
  const stateFile = `guard-state-${bot.username}.json`
  const state = { guardPos }

  try {
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2))
    console.log(`Guard state saved: ${guardPos ? 'position set' : 'cleared'}`)
  } catch (error) {
    console.error(`Failed to save guard state: ${error.message}`)
  }
}

// Load guard position from disk
function loadGuardState() {
  const stateFile = `guard-state-${bot.username}.json`

  try {
    if (!fs.existsSync(stateFile)) {
      console.log('No saved guard state found')
      return null
    }

    const data = fs.readFileSync(stateFile, 'utf8')
    const state = JSON.parse(data)

    if (state.guardPos) {
      console.log(`Loaded guard position: ${state.guardPos.x}, ${state.guardPos.y}, ${state.guardPos.z}`)
      return state.guardPos
    }

    return null
  } catch (error) {
    console.error(`Failed to load guard state: ${error.message}`)
    return null
  }
}

// Assign the given location to be guarded
async function guardArea(pos) {
  guardPos = pos
  saveGuardState()

  // Claim a bed for respawn
  await claimBed()

  // We we are not currently in combat, move to the guard pos
  if (!bot.pvp.target) {
    moveToGuardPos()
  }
}

// Cancel all pathfinder and combat
function stopGuarding() {
  guardPos = null
  bedClaimed = false
  saveGuardState()
  bot.pvp.stop()
  bot.pathfinder.setGoal(null)
}

// Pathfinder to the guard position
function moveToGuardPos() {
  bot.pathfinder.setMovements(new Movements(bot))
  bot.pathfinder.setGoal(new goals.GoalBlock(guardPos.x, guardPos.y, guardPos.z))
}

// Check if player named hermes is nearby
function isHermesNearby() {
  const hermesPlayer = bot.players['hermes']
  if (!hermesPlayer || !hermesPlayer.entity) return false

  const distance = bot.entity.position.distanceTo(hermesPlayer.entity.position)
  return distance < 32 // Within 32 blocks
}

// Enter sleep mode and monitor for hermes
async function enterSleepMode() {
  if (sleepMode) return // Already in sleep mode

  try {
    // Use bot position if guardPos doesn't have Vec3 methods (loaded from JSON)
    const searchPoint = guardPos.floored ? guardPos : bot.entity.position

    const beds = bot.findBlocks({
      matching: bot.registry.blocksByName.white_bed?.id,
      maxDistance: 32,
      count: 10,
      point: searchPoint
    })

    if (beds.length === 0) {
      return // No beds available, stay active and guard
    }

    // Set sleepMode AFTER confirming beds exist
    sleepMode = true

    // Pick ONE random bed to avoid all bots trying the same beds
    const randomIndex = Math.floor(Math.random() * beds.length)
    const bedPos = beds[randomIndex]

    try {
      const bedBlock = bot.blockAt(bedPos)
      if (!bedBlock) {
        sleepMode = false
        return
      }

      // Navigate to bed
      await bot.pathfinder.goto(new goals.GoalNear(bedPos.x, bedPos.y, bedPos.z, 2))

      // Sleep
      await bot.sleep(bedBlock)
      currentBed = bedBlock
      console.log("Entering sleep mode, will wake when hermes is nearby...")

      // Start monitoring for hermes (check more frequently)
      hermesCheckInterval = setInterval(() => {
        const nearby = isHermesNearby()
        if (nearby) {
          console.log("Hermes detected! Waking up to guard...")
          exitSleepMode()
        }
      }, 500) // Check every 0.5 seconds for faster response

    } catch (err) {
      // This bed didn't work, sleep mode failed
      sleepMode = false
      console.log(`Failed to sleep: ${err.message}`)
    }

  } catch (e) {
    console.log(`Failed to enter sleep mode: ${e.message}`)
    sleepMode = false
  }
}

// Exit sleep mode and resume guarding
function exitSleepMode() {
  if (!sleepMode) return

  sleepMode = false

  // Clear monitoring interval
  if (hermesCheckInterval) {
    clearInterval(hermesCheckInterval)
    hermesCheckInterval = null
  }

  // Wake up (only if actually sleeping)
  try {
    if (bot.isSleeping) {
      bot.wake()
    }
  } catch (e) {
    // Already awake or error waking
    console.log(`Wake error (non-critical): ${e.message}`)
  }

  // Resume guarding
  if (guardPos) {
    moveToGuardPos()
  }
}

// Called when the bot has killed it's target.
bot.on('stoppedAttacking', () => {
  if (guardPos) {
    moveToGuardPos()
  }
})

// Check for new enemies to attack
bot.on('physicsTick', () => {
  if (!guardPos) return // Do nothing if bot is not guarding anything

  // Check if hermes is nearby (even while sleeping)
  const hermesNearby = isHermesNearby()

  // If in sleep mode, check if hermes arrived to wake up
  if (sleepMode) {
    if (hermesNearby) {
      console.log("Hermes detected nearby! Waking up...")
      exitSleepMode()
    }
    return
  }

  // If hermes is not nearby and we're not in combat, try to enter sleep mode
  if (!hermesNearby && !bot.pvp.target) {
    enterSleepMode()
    // Don't return here - if sleep mode fails (no beds), we still want to attack
  }

  // Attack all nearby hostile mobs and guardians (unless in sleep mode)
  if (!sleepMode) {
    // Search for hostile mobs and guardians within 64 blocks (expanded radius)
    const entity = bot.nearestEntity((e) => {
      // Attack hostile mobs OR specifically target guardians
      const isHostile = e.type === 'hostile'
      const isGuardian = e.name === 'guardian' || e.name === 'elder_guardian'

      if (!isHostile && !isGuardian) return false

      const distance = bot.entity.position.distanceTo(e.position)
      return distance < 64 // Expanded from default ~16 to 64 blocks
    })
    if (entity) {
      // Start attacking
      bot.pvp.attack(entity)
    }
  }
})

// Claim a bed for respawning
async function claimBed() {
  if (bedClaimed) return

  try {
    // Use bot position if guardPos doesn't have Vec3 methods (loaded from JSON)
    const searchPoint = guardPos.floored ? guardPos : bot.entity.position

    const beds = bot.findBlocks({
      matching: bot.registry.blocksByName.white_bed?.id,
      maxDistance: 32,
      count: 10,
      point: searchPoint
    })

    if (beds.length === 0) {
      console.log("No beds found nearby")
      return
    }

    // Pick ONE random bed to avoid conflicts when multiple bots are running
    const randomIndex = Math.floor(Math.random() * beds.length)
    const bedPos = beds[randomIndex]

    try {
      const bedBlock = bot.blockAt(bedPos)
      if (!bedBlock) return

      // Navigate to the bed
      await bot.pathfinder.goto(new goals.GoalNear(bedPos.x, bedPos.y, bedPos.z, 2))

      // Sleep to set respawn point
      await bot.sleep(bedBlock)
      console.log("Bed claimed for respawn")
      bedClaimed = true

      // Wake up immediately and return to guard position
      bot.wake()
    } catch (err) {
      // This bed didn't work
      console.log(`Failed to claim bed: ${err.message}`)
    }
  } catch (e) {
    console.log(`Failed to claim bed: ${e.message}`)
  }
}

// Listen for player commands
bot.on('chat', (username, message) => {
  // Guard the location the player is standing
  const guardCommand = process.env.GUARD_COMMAND || 'guard'
  if (message === guardCommand) {
    const player = bot.players[username]

    if (!player) {
      bot.chat("I can't see you.")
      return
    }

    bot.chat('I will guard that location.')
    guardArea(player.entity.position)
  }

  // Stop guarding
  if (message === 'stop') {
    bot.chat('I will no longer guard this area.')
    stopGuarding()
  }
})

// Handle errors gracefully
bot.on('error', (err) => {
  console.error(`Bot error: ${err.message}`)
})

bot.on('end', (reason) => {
  console.log(`Bot disconnected: ${reason || 'Unknown reason'}`)
  console.log('Container will restart automatically...')
})

bot.on('kicked', (reason) => {
  console.log(`Bot was kicked: ${reason}`)
})
