# Guard Position Persistence Design

**Date:** 2025-11-20
**Status:** Approved

## Problem

The Minecraft guard bot loses its guard position when it restarts, requiring manual re-guarding. The bot should remember and automatically resume guarding its last known position on spawn.

## Requirements

- Store guard position to disk when set
- Load guard position on bot spawn
- Automatically resume guarding if a saved position exists
- Support multiple bots with independent state files
- Persist across bot disconnects/crashes (but not container recreations)

## Solution

### File Storage

Each bot maintains its own JSON state file:
- **Location:** Project root directory
- **Filename pattern:** `guard-state-{username}.json`
- **Format:**
  ```json
  {
    "guardPos": { "x": 123, "y": 64, "z": -456 }
  }
  ```
- **Null state:** `{ "guardPos": null }` or file doesn't exist

### Components

#### New Functions

**`loadGuardState()`**
- Reads `guard-state-{bot.username}.json` using `fs.readFileSync`
- Parses JSON and returns `guardPos` or `null`
- Called once during spawn event
- Error handling: logs errors, returns `null` on missing/corrupted files

**`saveGuardState()`**
- Writes current `guardPos` to `guard-state-{bot.username}.json`
- Uses `fs.writeFileSync` for atomic operations
- Called whenever guard state changes (guard or stop commands)
- Error handling: logs errors, doesn't crash bot

#### Modified Functions

**`guardArea(pos)`** (main.js:43)
- Add `saveGuardState()` call after setting `guardPos`

**`stopGuarding()`** (main.js:56)
- Add `saveGuardState()` call to persist null state

**`bot.once("spawn")` handler** (main.js:22)
- After loading plugins, call `loadGuardState()`
- If position exists, automatically call `guardArea()` with loaded position

### Data Flow

```
Bot Startup:
  spawn → load plugins → loadGuardState() → guardArea(savedPos) [if exists]

Guard Command:
  chat → guardArea() → guardPos set → saveGuardState() → file written

Stop Command:
  chat → stopGuarding() → guardPos = null → saveGuardState() → file updated

Bot Restart:
  (cycle repeats)
```

### Error Handling

| Scenario | Behavior |
|----------|----------|
| File missing | Treat as no saved position, wait for command |
| Corrupted JSON | Log error, treat as missing file |
| Write failure | Log error, continue bot operation |
| Invalid coordinates | Validation in `guardArea()` prevents saving bad data |

### Docker Persistence

State files persist within container filesystem:
- **Persists:** Bot disconnects, crashes, restarts
- **Lost:** Container recreation (`docker-compose down`)

No volume mounts added per user preference.

## Implementation Notes

- Use Node.js `fs` module (already available, no new dependencies)
- Synchronous file operations to avoid race conditions
- Bot username from `bot.username` ensures unique filenames per bot
- Files created in working directory (project root)

## Testing Plan

1. Set guard position via chat command
2. Verify JSON file created with correct coordinates
3. Restart bot (disconnect/reconnect)
4. Verify bot automatically resumes guarding same position
5. Issue stop command, verify file updated with null
6. Restart bot, verify no auto-guarding occurs
