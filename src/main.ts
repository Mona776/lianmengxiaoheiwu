import { AssetLoader } from './engine/AssetLoader'
import { InputManager } from './engine/InputManager'
import { GameLoop } from './engine/GameLoop'
import { TransitionManager } from './engine/TransitionManager'
import { LobbyScene } from './scenes/LobbyScene'
import { CounterScene } from './scenes/CounterScene'
import { EntranceScene } from './scenes/EntranceScene'
import { SideDoorScene } from './scenes/SideDoorScene'
import { PowerRoomScene } from './scenes/PowerRoomScene'
import { ChestScene } from './scenes/ChestScene'
import { PcScene } from './scenes/PcScene'
import { OfficeScene } from './scenes/OfficeScene'
import type { SharedState } from './types'
import { GameProgress } from './engine/GameProgress'
import { FLAG } from './data/progressKeys'

const VIRTUAL_W = 1280
const VIRTUAL_H = 720

const ASSETS = {
  officeBg:   '/assets/scenes/office_bg.png',
  lobbyBg:    '/assets/scenes/lobby_bg.png',
  counterBg:  '/assets/scenes/counter_bg.png',
  entranceBg: '/assets/scenes/entrance_bg.png',
  pcBg:       '/assets/scenes/pc_bg.png',
  sideDoorBg:    '/assets/scenes/side_door_bg.png',
  powerRoomBg:   '/assets/scenes/power_room_bg.png',
  chestCloseBg:  '/assets/sprites/chest_closeup.png',
  chestOpenBg:   '/assets/sprites/chest_open.png',
  chestEmptyBg:  '/assets/sprites/chest_empty.png',
}

// ── 全局游戏进度 ──────────────────────────────────────────────────
export const progress = new GameProgress()

// SharedState 作为 PcScene / LobbyScene 的 powerRestored 桥接
// 保持原有接口不变，内部同步到 GameProgress
const sharedState: SharedState = {
  get powerRestored() { return progress.has(FLAG.POWER_ON) },
  set powerRestored(v: boolean) {
    if (v) progress.set(FLAG.POWER_ON)
    else   progress.unset(FLAG.POWER_ON)
  },
}

// ── 桌面 UI 覆盖层 ────────────────────────────────────────────────
const desktopOverlay = document.getElementById('desktop-overlay') as HTMLDivElement
let desktopVisible = false

function showDesktop() {
  desktopOverlay.style.display = 'block'
  requestAnimationFrame(() => { desktopOverlay.style.opacity = '1' })
  desktopVisible = true
  // 启动 QQ 新消息计时器（桌面 JS 里定义的函数）
  const fn = (window as any).startQQTimer
  if (typeof fn === 'function') fn()
}

function hideDesktop() {
  desktopOverlay.style.opacity = '0'
  setTimeout(() => { desktopOverlay.style.display = 'none'; desktopVisible = false }, 650)
}

document.addEventListener('enter-game', () => {
  hideDesktop()
  setTimeout(() => {
    state = 'transitioning'
    canvas.style.cursor = 'default'
    transition.goToPc(() => { state = 'pc' })
  }, 400)
})

// ── 开场视频 ──────────────────────────────────────────────────────
const introVideo  = document.getElementById('intro-video')  as HTMLVideoElement
const startPrompt = document.getElementById('start-prompt') as HTMLDivElement

introVideo.src = '/assets/intro.mp4'
introVideo.preload = 'auto'

function finishIntro() {
  introVideo.pause()
  introVideo.style.opacity = '0'
  setTimeout(() => { introVideo.style.display = 'none' }, 850)
}

introVideo.addEventListener('ended', finishIntro, { once: true })

// 等用户点击后再播（解决浏览器自动播放限制）
startPrompt.addEventListener('click', () => {
  startPrompt.style.display = 'none'
  introVideo.play()
}, { once: true })

const canvas = document.getElementById('game') as HTMLCanvasElement
canvas.width  = VIRTUAL_W
canvas.height = VIRTUAL_H

function resize() {
  const scale = Math.min(window.innerWidth / VIRTUAL_W, window.innerHeight / VIRTUAL_H)
  canvas.style.width  = `${Math.floor(VIRTUAL_W * scale)}px`
  canvas.style.height = `${Math.floor(VIRTUAL_H * scale)}px`
}
window.addEventListener('resize', resize)
resize()

const ctx = canvas.getContext('2d')!
const loader = new AssetLoader()
const input  = new InputManager(canvas)

type GameState = 'office' | 'lobby' | 'transitioning' | 'counter' | 'chest' | 'entrance' | 'side-door' | 'power-room' | 'pc'
let state: GameState = 'office'
let mouseX = 0
let mouseY = 0

let office:   OfficeScene
let lobby:    LobbyScene
let counter:  CounterScene
let entrance: EntranceScene
let chest:      ChestScene
let sideDoor:   SideDoorScene
let powerRoom:  PowerRoomScene
let pc:       PcScene
let transition: TransitionManager

input.onMouse(e => {
  if (e.type === 'move') {
    mouseX = e.x
    mouseY = e.y

    // Dev 模式下把事件交给 lobby 内部处理
    if (state === 'lobby' && lobby.devMode) {
      lobby.handleDevMouse(e)
      canvas.style.cursor = 'default'
      return
    }

    if (state !== 'transitioning') {
      let pointer = false
      if (state === 'office')    pointer = office.isHoverable(e.x, e.y)
      if (state === 'lobby')     pointer = !!lobby.handleClick(e.x, e.y)
      if (state === 'counter')   pointer = counter.isHoverable(e.x, e.y)
      if (state === 'chest')     pointer = chest.isHoverable(e.x, e.y)
      if (state === 'entrance')  pointer = !!entrance.handleClick(e.x, e.y)
      if (state === 'side-door')  pointer = !!sideDoor.handleClick(e.x, e.y)
      if (state === 'power-room') pointer = powerRoom.isHoverable(e.x, e.y)
      if (state === 'pc')         pointer = pc.isHoverable(e.x, e.y)
      canvas.style.cursor = pointer ? 'pointer' : 'default'
    }
  }

  if ((e.type === 'down' || e.type === 'move' || e.type === 'up') && state === 'office' && office.devMode) {
    office.handleDevMouse(e)
    return
  }

  if ((e.type === 'down' || e.type === 'move' || e.type === 'up') && state === 'lobby' && lobby.devMode) {
    lobby.handleDevMouse(e)
    return
  }

  // 箱子场景
  if (state === 'chest') {
    if (chest.devMode && (e.type==='down'||e.type==='move'||e.type==='up')) {
      chest.handleDevMouse(e); return
    }
    if (e.type === 'down') { chest.handleMouseDown(e.x, e.y); return }
    if (e.type === 'up')   { chest.handleMouseUp(e.x, e.y);   return }
  }

  if ((e.type === 'down' || e.type === 'move' || e.type === 'up') && state === 'counter' && counter.devMode) {
    counter.handleDevMouse(e)
    return
  }

  if ((e.type === 'down' || e.type === 'move' || e.type === 'up') && state === 'pc' && pc.devMode) {
    pc.handleDevMouse(e)
    return
  }

  if (e.type === 'click' && state !== 'transitioning') {
    if (state === 'office') {
      const action = office.handleClick(e.x, e.y)
      if (action === 'show-desktop') {
        showDesktop()
      }
    } else if (state === 'lobby' && !lobby.devMode) {
      const action = lobby.handleClick(e.x, e.y)
      if (action === 'go-counter') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToCounter(() => { state = 'counter' })
      } else if (action === 'go-entrance') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToEntrance(0.52, 0.38, () => { state = 'entrance' })
      } else if (action === 'go-side-door') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToSideDoor(0.88, 0.45, () => { state = 'side-door' })
      } else if (action === 'go-pc') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToPc(() => { state = 'pc' })
      }
    } else if (state === 'counter') {
      const action = counter.handleClick(e.x, e.y)
      if (action === 'go-lobby') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToLobbyFromCounter(() => { state = 'lobby' })
      } else if (action === 'go-chest') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToChest(0.5, 0.55, () => { state = 'chest' })
      } else if (action === 'open-note-detail') {
        const fn = (window as any).showNoteDetail
        if (typeof fn === 'function') fn()
      }
    } else if (state === 'chest') {
      const action = chest.handleClick(e.x, e.y)
      if (action === 'go-counter') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToCounterFromChest(() => { state = 'counter' })
      }
    } else if (state === 'entrance') {
      const action = entrance.handleClick(e.x, e.y)
      if (action === 'go-lobby') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToLobbyFromEntrance(() => { state = 'lobby' })
      }
    } else if (state === 'side-door') {
      const action = sideDoor.handleClick(e.x, e.y)
      if (action === 'go-lobby') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToLobbyFromSideDoor(() => { state = 'lobby' })
      } else if (action === 'side-door-open') {
        // 门中心作为推进焦点（约 x:0.45, y:0.5）
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToPowerRoom(0.45, 0.5, () => { state = 'power-room' })
      }
    } else if (state === 'power-room') {
      const action = powerRoom.handleClick(e.x, e.y)
      if (action === 'go-side-door') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToSideDoorFromPowerRoom(() => { state = 'side-door' })
      }
    } else if (state === 'pc') {
      const action = pc.handleClick(e.x, e.y)
      if (action === 'go-lobby') {
        state = 'transitioning'
        canvas.style.cursor = 'default'
        transition.goToLobbyFromPc(() => { state = 'lobby' })
      } else if (action === 'open-pc-desktop') {
        const fn = (window as any).showPcDesktop
        if (typeof fn === 'function') fn()
      }
    }
  }
})

input.onKey(key => {
  if (key === 'Escape') {
    // 羊皮纸详情开着时，ESC 关掉它
    const noteDetail = document.getElementById('note-detail-overlay')
    if (noteDetail && noteDetail.style.display !== 'none') {
      const fn = (window as any).hideNoteDetail
      if (typeof fn === 'function') fn()
      return
    }
    // PC 桌面覆盖层开着时，ESC 关掉它
    const pcDesk = document.getElementById('pc-desktop-overlay')
    if (pcDesk && pcDesk.style.display !== 'none' && pcDesk.style.opacity !== '0') {
      const fn = (window as any).hidePcDesktop
      if (typeof fn === 'function') fn()
      return
    }
    // Dev 模式下 Escape 只退出 Dev 模式，不切换场景
    if (state === 'pc' && pc.devMode) {
      pc.devMode = false
      return
    }
    if (state === 'counter') {
      state = 'transitioning'
      canvas.style.cursor = 'default'
      transition.goToLobbyFromCounter(() => { state = 'lobby' })
    } else if (state === 'chest') {
      state = 'transitioning'
      canvas.style.cursor = 'default'
      transition.goToCounterFromChest(() => { state = 'counter' })
    } else if (state === 'entrance') {
      state = 'transitioning'
      canvas.style.cursor = 'default'
      transition.goToLobbyFromEntrance(() => { state = 'lobby' })
    } else if (state === 'side-door') {
      state = 'transitioning'
      canvas.style.cursor = 'default'
      transition.goToLobbyFromSideDoor(() => { state = 'lobby' })
    } else if (state === 'pc') {
      state = 'transitioning'
      canvas.style.cursor = 'default'
      transition.goToLobbyFromPc(() => { state = 'lobby' })
    }
  }

  if ((key === 'd' || key === 'D') && state === 'office') {
    office.devMode = !office.devMode
    console.log(`%c办公室 Dev 模式：${office.devMode ? '开启' : '关闭'}`, 'color:#ff88ff;font-weight:bold')
  }

  if ((key === 'd' || key === 'D') && state === 'side-door') {
    sideDoor.devMode = !sideDoor.devMode
    console.log(`%c侧门 Dev 模式：${sideDoor.devMode ? '开启' : '关闭'}`, 'color:#ff88ff;font-weight:bold')
  }

  if (state === 'side-door' && sideDoor.devMode) {
    sideDoor.handleDevKey(key)
  }

  // 配电室：ESC 返回侧门
  if (key === 'Escape' && state === 'power-room') {
    state = 'transitioning'
    canvas.style.cursor = 'default'
    transition.goToSideDoorFromPowerRoom(() => { state = 'side-door' })
  }

  if (state === 'office' && office.devMode) {
    office.handleDevKey(key)
  }

  if ((key === 'd' || key === 'D') && state === 'lobby') {
    lobby.devMode = !lobby.devMode
    console.log(`%cDev 模式：${lobby.devMode ? '开启' : '关闭'}`, 'color:#00ccff;font-weight:bold')
  }

  if ((key === 'd' || key === 'D') && state === 'pc') {
    pc.devMode = !pc.devMode
    console.log(`%c电脑场景 Dev 模式：${pc.devMode ? '开启' : '关闭'}`, 'color:#00ccff;font-weight:bold')
  }

  if (state === 'lobby' && lobby.devMode) {
    lobby.handleDevKey(key)
  }

  if ((key === 'd' || key === 'D') && state === 'chest') {
    chest.devMode = !chest.devMode
    console.log(`%c箱子 Dev 模式：${chest.devMode?'开启':'关闭'}`, 'color:#ff88ff;font-weight:bold')
  }
  if (state === 'chest' && chest.devMode) chest.handleDevKey(key)

  if ((key === 'd' || key === 'D') && state === 'counter') {
    counter.devMode = !counter.devMode
    console.log(`%c营业台 Dev 模式：${counter.devMode ? '开启' : '关闭'}`, 'color:#f4c86a;font-weight:bold')
  }
  if (state === 'counter' && counter.devMode) {
    counter.handleDevKey(key)
  }

  if (state === 'pc' && pc.devMode) {
    pc.handleDevKey(key)
  }

  // G 键：任何场景下打印当前游戏进度（调试用）
  if (key === 'g' || key === 'G') {
    progress.debug()
  }
})

const loop = new GameLoop(
  dt => {
    transition.update(dt)
    if (state === 'office')    office.update(dt, mouseX, mouseY)
    if (state === 'lobby')     lobby.update(dt, mouseX, mouseY)
    if (state === 'counter')   counter.update(dt, mouseX, mouseY)
    if (state === 'chest')     chest.update(dt, mouseX, mouseY)
    if (state === 'entrance')  entrance.update(dt, mouseX, mouseY)
    if (state === 'side-door')  sideDoor.update(dt, mouseX, mouseY)
    if (state === 'power-room') powerRoom.update(dt, mouseX, mouseY)
    if (state === 'pc')         pc.update(dt, mouseX, mouseY)
  },
  () => {
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, VIRTUAL_W, VIRTUAL_H)

    if (transition.isActive()) {
      transition.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'office') {
      office.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'lobby') {
      lobby.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'counter') {
      counter.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'chest') {
      chest.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'entrance') {
      entrance.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'side-door') {
      sideDoor.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'power-room') {
      powerRoom.render(ctx, VIRTUAL_W, VIRTUAL_H)
    } else if (state === 'pc') {
      pc.render(ctx, VIRTUAL_W, VIRTUAL_H)
    }
  },
)

function showError(msg: string) {
  ctx.fillStyle = '#1a0a05'
  ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H)
  ctx.fillStyle = '#ff6666'
  ctx.font = '16px monospace'
  ctx.fillText('加载失败：', 40, 80)
  ctx.fillStyle = '#ccc'
  ctx.font = '13px monospace'
  msg.split('\n').forEach((line, i) => ctx.fillText(line, 40, 110 + i * 22))
}

async function init() {
  try {
    await loader.loadAll(Object.values(ASSETS))
    const lobbyImg    = loader.get(ASSETS.lobbyBg)
    const counterImg  = loader.get(ASSETS.counterBg)
    const entranceImg = loader.get(ASSETS.entranceBg)
    const pcImg       = loader.get(ASSETS.pcBg)
    const sideDoorImg = loader.get(ASSETS.sideDoorBg)
    if (!lobbyImg || !counterImg || !entranceImg || !pcImg || !sideDoorImg)
      throw new Error('素材加载失败，请检查 public/assets/scenes/')
    office     = new OfficeScene(loader, ASSETS.officeBg)
    lobby      = new LobbyScene(loader, ASSETS.lobbyBg, sharedState)
    counter    = new CounterScene(loader, ASSETS.counterBg)
    entrance   = new EntranceScene(loader, ASSETS.entranceBg)
    sideDoor   = new SideDoorScene(loader, ASSETS.sideDoorBg, progress)
    powerRoom  = new PowerRoomScene(loader, ASSETS.powerRoomBg, progress)
    chest      = new ChestScene(loader, progress)
    pc         = new PcScene(loader, ASSETS.pcBg, sharedState)
    const powerRoomImg = loader.get(ASSETS.powerRoomBg)!
    // ChestScene 的 TransitionManager 图用 counterImg 作占位（箱子图是 PNG 用独立 Image 加载）
    transition = new TransitionManager(lobbyImg, counterImg, entranceImg, pcImg, sideDoorImg, powerRoomImg, counterImg)
    loop.start()
  } catch (err) {
    console.error(err)
    showError(err instanceof Error ? err.message : String(err))
  }
}

init()
