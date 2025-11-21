# Shulker Looting System Design

**Date:** 2025-11-19
**Status:** Approved
**Approach:** Sequential Guard Setup

## Overview

Add automatic shulker box looting to the guard bot, allowing it to search for nearby shulker boxes and equip weapons and armor to empty inventory slots.

## Requirements

- Search for shulkers when player issues "guard" command
- Search for shulkers periodically when returning to guard position after combat
- Only equip items to empty slots (no replacements/upgrades)
- Equip weapons (swords/axes) and armor (helmet, chestplate, leggings, boots)

## Architecture

### Integration Points

1. **Initial Equipment Check**: Called in `guardArea(pos)` before moving to guard position
2. **Periodic Re-check**: Called in `moveToGuardPos()` after returning from combat

### Core Components

#### `checkAndEquipGear(centerPos)`
Main orchestrator function that:
- Sets `isLooting` flag to prevent concurrent looting
- Calls `findNearbyShulkers(centerPos, 32)` to locate shulker boxes
- Iterates through found shulkers and calls `lootShulker(shulkerBlock)` for each
- Clears `isLooting` flag when complete
- Logs summary of items equipped

#### `findNearbyShulkers(centerPos, radius)`
Locates shulker boxes:
- Uses `bot.findBlocks()` to search for all shulker box variants
- Searches within specified radius (default 32 blocks)
- Returns array of block positions
- Shulker variants to search: all colored shulker boxes plus standard shulker_box

#### `lootShulker(shulkerBlock)`
Opens and processes a single shulker:
- Pathfinds to shulker location using `bot.pathfinder`
- Opens container using `bot.openContainer(shulkerBlock)`
- Iterates through `container.slots`
- For each item, calls `shouldEquipItem(item)`
- If eligible, equips using `bot.equip(item, destination)`
- Closes container when complete
- Error handling: catch and log failures, continue processing

#### `shouldEquipItem(item)`
Determines if item should be equipped:
- Check item type (sword, axe, helmet, chestplate, leggings, boots)
- Map item type to equipment slot destination
- Check if destination slot is currently empty
- Return true/false and destination slot

### Item Type Mapping

| Item Type | Destination Slot | Check Method |
|-----------|------------------|--------------|
| Sword, Axe | 'hand' | `bot.heldItem === null` |
| Helmet | 'head' | `bot.inventory.slots[5] === null` |
| Chestplate | 'torso' | `bot.inventory.slots[6] === null` |
| Leggings | 'legs' | `bot.inventory.slots[7] === null` |
| Boots | 'feet' | `bot.inventory.slots[8] === null` |

## Error Handling

- Wrap shulker opening in try/catch (container might be open, block might be inaccessible)
- Wrap equip operations in try/catch (item might be invalid, slot might have changed)
- Log all errors but continue processing remaining shulkers
- If pathfinding fails, skip that shulker and move to next

## State Management

- Add `isLooting` flag to prevent concurrent looting attempts
- No state cleanup needed on bot disconnect (flag resets on bot recreate)

## Search Radius

- Default: 32 blocks from guard position
- Configurable via parameter to `checkAndEquipGear()`
- Balances thoroughness with performance

## Flow Diagram

```
Player says "guard" → guardArea(pos) called
                    ↓
              checkAndEquipGear(pos)
                    ↓
              findNearbyShulkers(pos, 32)
                    ↓
         [for each shulker found]
                    ↓
              lootShulker(block)
                    ↓
         pathfind → open → check items → equip
                    ↓
              moveToGuardPos()
                    ↓
              Start guarding

Bot kills mob → stoppedAttacking event
                    ↓
              moveToGuardPos()
                    ↓
              checkAndEquipGear(guardPos)
                    ↓
              [repeat looting process]
                    ↓
              Continue guarding
```

## Testing Approach

1. Place shulkers with various armor/weapon combinations near guard position
2. Issue "guard" command and verify bot loots before guarding
3. Verify bot only equips to empty slots
4. Remove items from bot, trigger combat, verify periodic looting on return
5. Test with no shulkers (should proceed normally)
6. Test with inaccessible shulkers (should skip and continue)

## Future Enhancements (Not in Scope)

- Item quality comparison (diamond > iron > stone)
- Taking specific items by request
- Storing excess items in shulkers
- Cooldown timer for periodic checks
