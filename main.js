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


// Called when the bot has killed it's target.
bot.on('stoppedAttacking', () => {
  if (guardPos) {
    moveToGuardPos()
  }
})

// Check for new enemies to attack
bot.on('physicsTick', () => {
  if (!guardPos) return // Do nothing if bot is not guarding anything

  // Get all entities and find hostile mobs/guardians within range
  const entities = Object.values(bot.entities)
  const targets = entities
    .filter(e => {
      if (!e || !e.position) return false

      // Attack hostile mobs OR specifically target guardians
      const isHostile = e.type === 'hostile'
      const isGuardian = e.name === 'guardian' || e.name === 'elder_guardian'

      if (!isHostile && !isGuardian) return false

      // Check distance (expanded to 128 blocks for better coverage)
      const distance = bot.entity.position.distanceTo(e.position)
      return distance < 128
    })
    .sort((a, b) => {
      // Sort by distance, closest first
      const distA = bot.entity.position.distanceTo(a.position)
      const distB = bot.entity.position.distanceTo(b.position)
      return distA - distB
    })

  // Attack the closest target
  if (targets.length > 0) {
    bot.pvp.attack(targets[0])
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
