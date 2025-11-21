# Guard Position Persistence Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enable the guard bot to persist its guard position to disk and automatically resume guarding on restart.

**Architecture:** Per-bot JSON state files (`guard-state-{username}.json`) store guard coordinates. Load on spawn, save on state changes.

**Tech Stack:** Node.js fs module (built-in), mineflayer bot

---

## Task 1: Add File System Module

**Files:**
- Modify: `/Users/robertwendt/mc-guard/main.js:1-11`

**Step 1: Add fs import**

Add the fs module import at the top of the file after other requires:

```javascript
const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const pvp = require('mineflayer-pvp').plugin
const armorManager = require("mineflayer-armor-manager");
const autoEat = require('mineflayer-auto-eat')
const fs = require('fs')
```

**Step 2: Verify no syntax errors**

Run: `node -c main.js`
Expected: No output (successful syntax check)

**Step 3: Commit**

```bash
git add main.js
git commit -m "feat: add fs module for state persistence"
```

---

## Task 2: Create State Save Function

**Files:**
- Modify: `/Users/robertwendt/mc-guard/main.js:36-40`

**Step 1: Add saveGuardState function**

Add this function after the variable declarations (after line 40):

```javascript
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
```

**Step 2: Verify syntax**

Run: `node -c main.js`
Expected: No output

**Step 3: Commit**

```bash
git add main.js
git commit -m "feat: add saveGuardState function"
```

---

## Task 3: Create State Load Function

**Files:**
- Modify: `/Users/robertwendt/mc-guard/main.js` (after saveGuardState)

**Step 1: Add loadGuardState function**

Add this function after `saveGuardState`:

```javascript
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
```

**Step 2: Verify syntax**

Run: `node -c main.js`
Expected: No output

**Step 3: Commit**

```bash
git add main.js
git commit -m "feat: add loadGuardState function"
```

---

## Task 4: Save State When Guarding Starts

**Files:**
- Modify: `/Users/robertwendt/mc-guard/main.js:43-53` (guardArea function)

**Step 1: Add saveGuardState call to guardArea**

Modify the `guardArea` function to save state after setting guardPos:

```javascript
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
```

**Step 2: Verify syntax**

Run: `node -c main.js`
Expected: No output

**Step 3: Commit**

```bash
git add main.js
git commit -m "feat: save guard state when guarding starts"
```

---

## Task 5: Save State When Guarding Stops

**Files:**
- Modify: `/Users/robertwendt/mc-guard/main.js:56-61` (stopGuarding function)

**Step 1: Add saveGuardState call to stopGuarding**

Modify the `stopGuarding` function to save cleared state:

```javascript
// Cancel all pathfinder and combat
function stopGuarding() {
  guardPos = null
  bedClaimed = false
  saveGuardState()
  bot.pvp.stop()
  bot.pathfinder.setGoal(null)
}
```

**Step 2: Verify syntax**

Run: `node -c main.js`
Expected: No output

**Step 3: Commit**

```bash
git add main.js
git commit -m "feat: save guard state when guarding stops"
```

---

## Task 6: Auto-Resume Guarding on Spawn

**Files:**
- Modify: `/Users/robertwendt/mc-guard/main.js:22-35` (spawn event handler)

**Step 1: Add auto-resume logic to spawn handler**

Modify the spawn event handler to load and resume guarding:

```javascript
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

  // Load and resume guard position if it exists
  const savedPos = loadGuardState()
  if (savedPos) {
    console.log('Resuming guarding at saved position...')
    guardArea(savedPos)
  }
});
```

**Step 2: Verify syntax**

Run: `node -c main.js`
Expected: No output

**Step 3: Commit**

```bash
git add main.js
git commit -m "feat: auto-resume guarding on spawn from saved state"
```

---

## Task 7: Manual Testing

**Files:**
- Test: `/Users/robertwendt/mc-guard/main.js` (full integration)

**Step 1: Test initial state (no saved position)**

Run: `node main.js`

Expected behavior:
- Bot connects
- Console shows: "No saved guard state found"
- Bot waits for guard command

Stop the bot (Ctrl+C)

**Step 2: Test saving guard position**

Run: `node main.js`

In Minecraft, have a player say "guard" in chat

Expected behavior:
- Bot responds: "I will guard that location."
- Console shows: "Guard state saved: position set"
- File `guard-state-{username}.json` created with coordinates

Verify file contents: `cat guard-state-guard.json`
Expected: JSON with guardPos object containing x, y, z coordinates

**Step 3: Test auto-resume on restart**

Stop bot (Ctrl+C), then restart: `node main.js`

Expected behavior:
- Bot connects
- Console shows: "Loaded guard position: x, y, z"
- Console shows: "Resuming guarding at saved position..."
- Bot navigates to guard position automatically

**Step 4: Test clearing guard state**

In Minecraft, have a player say "stop" in chat

Expected behavior:
- Bot responds: "I will no longer guard this area."
- Console shows: "Guard state saved: cleared"

Verify file contents: `cat guard-state-guard.json`
Expected: JSON with `"guardPos": null`

**Step 5: Test restart with cleared state**

Stop bot (Ctrl+C), then restart: `node main.js`

Expected behavior:
- Bot connects
- Bot does NOT auto-resume guarding
- Bot waits for guard command

**Step 6: Document test results**

If all tests pass, proceed to final commit. If any fail, debug and fix before continuing.

---

## Task 8: Final Integration Commit

**Files:**
- Modify: All changes from previous tasks

**Step 1: Verify all changes are committed**

Run: `git status`
Expected: "nothing to commit, working tree clean"

**Step 2: Review commit history**

Run: `git log --oneline -8`
Expected: See all 6 feature commits from previous tasks

**Step 3: (Optional) Create summary documentation**

Only if requested, add usage notes to README or docs

---

## Verification Checklist

After completing all tasks, verify:

- [ ] Bot starts without saved state (clean slate works)
- [ ] Guard command saves state to JSON file
- [ ] Bot restart auto-resumes guarding from saved position
- [ ] Stop command clears saved state
- [ ] Bot restart after stop does NOT auto-resume
- [ ] Multiple bots maintain separate state files
- [ ] No crashes on corrupted/missing JSON files

## Notes

- **Git initialization:** This project isn't a git repo yet. Initialize with `git init` before running commit commands, or skip commits if not using version control.
- **Docker testing:** Test in Docker environment if that's the deployment target: `docker-compose up --build`
- **Multiple bots:** Each bot (guard, guard2, monguard, etc.) will create its own state file automatically
