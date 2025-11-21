const mineflayer = require('mineflayer')

const bot = mineflayer.createBot({
  host: 'centerbeam.proxy.rlwy.net',
  port: 40387,
  username: 'flyer',
  password: 'qwerty123'
})

bot.on('error', err => {
  console.log(err)
})

bot.on('kicked', err => {
  console.log(err)
})

bot.on('spawn', async function () {
  bot.chat(`/give ${bot.username} minecraft:elytra`)
  bot.chat(`/give ${bot.username} minecraft:firework_rocket 64`)

  await sleep(1000)
  const elytraItem = bot.inventory.slots.find(item => item?.name === 'elytra')
  if (elytraItem == null) {
    console.log('no elytra')
    return
  }
  await bot.equip(elytraItem, 'torso')
  const fireworkItem = bot.inventory.slots.find(item => item?.name === 'firework_rocket')
  if (fireworkItem == null) {
    console.log('no fireworks')
    return
  }
  await bot.equip(fireworkItem, 'hand')
})

bot.on('chat', async (username, message) => {
  if (message === 'fly') {
    await bot.look(bot.entity.yaw, 50 * Math.PI / 180)
    bot.setControlState('jump', true)
    bot.setControlState('jump', false)
    await sleep(50)

    // try to fly
    try {
      await bot.elytraFly()
    } catch (err) {
      bot.chat(`Failed to fly: ${err}`)
      return
    }
    await sleep(50)

    // use rocket
    bot.activateItem()
  }
})

function sleep (ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}
