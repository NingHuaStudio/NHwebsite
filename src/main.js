import './style.css'
import './edit.css'
import { applySavedTexts, enableTextEditing } from './edit-texts.js'
import { isEditMode, setEditMode, mountEditBadge } from './edit-mode.js'

// 整页滚动：一次滑动只切换一个 part
const panels = Array.from(document.querySelectorAll('.panel'))
let current = 0
let locked = false
let unlockTimer = null

// ---------- 首页入场动效：加载与每次回到首页时播放 ----------
const heroBrand = document.querySelector('.hero-brand')
const brandEls = Array.from(
  document.querySelectorAll(
    '.brand-mark, .brand-wordmark, .brand-studio, .brand-tagline, .brand-mark svg, .brand-wordmark svg, .brand-studio svg',
  ),
)
let heroFallbackTimer = null

// 兜底：若浏览器环境暂停了 CSS 动画（如后台/内嵌预览），
// 2 秒后仍未显示则直接跳到终态，避免内容一直停在透明/遮罩状态
function scheduleHeroFallback() {
  clearTimeout(heroFallbackTimer)
  heroFallbackTimer = setTimeout(() => {
    brandEls.forEach((el) => {
      const style = getComputedStyle(el)
      const hiddenByOpacity = parseFloat(style.opacity) === 0
      const hiddenByReveal = parseFloat(style.getPropertyValue('--reveal')) < 100
      if (hiddenByOpacity || hiddenByReveal) {
        el.style.animation = 'none'
      }
    })
  }, 2000)
}

// 重置 CSS 动画，使其从头再播放一次
function replayHeroAnimation() {
  if (!heroBrand || brandEls.length === 0) return
  brandEls.forEach((el) => {
    el.style.animation = 'none'
  })
  void heroBrand.offsetWidth // 强制回流，确保动画被重置
  brandEls.forEach((el) => {
    el.style.animation = ''
  })
  scheduleHeroFallback()
}

// 首页背景光晕：跟随鼠标移动，带缓动延迟
const hero = document.querySelector('.hero')
const glow = document.querySelector('.hero-glow')

// ---------- Logo / 艺术字光泽：高光方向随光晕位置与整体位移实时变化 ----------
const heroFx = {
  nx: 0, // 整体跟随位移的归一化偏移（-1 ~ 1）
  ny: 0,
  glowX: hero ? hero.clientWidth * 0.5 : 0, // 光晕中心（hero 坐标系）
  glowY: 0,
}
const glossMark = document.getElementById('gloss-mark')
const glossWm = document.getElementById('gloss-wm')
const glossDarkStops = [
  document.getElementById('gloss-mark-dark'),
  document.getElementById('gloss-wm-dark'),
].filter(Boolean)

function updateGloss() {
  if ((!glossMark && !glossWm) || !hero) return
  const heroW = hero.clientWidth || 1
  const heroH = hero.clientHeight || 1
  // 主体中心（含跟随鼠标的位移偏移）
  const brandX = heroW / 2 + heroFx.nx * 12
  const brandY = heroH / 2 + heroFx.ny * 12
  // 光源方向：从主体指向光晕中心
  let lx = heroFx.glowX - brandX
  let ly = heroFx.glowY - brandY
  const dist = Math.hypot(lx, ly) || 1
  lx /= dist
  ly /= dist

  const off = 0.62
  const x1 = (0.5 - lx * off).toFixed(3)
  const y1 = (0.5 - ly * off).toFixed(3)
  const x2 = (0.5 + lx * off).toFixed(3)
  const y2 = (0.5 + ly * off).toFixed(3)

  for (const g of [glossMark, glossWm]) {
    if (!g) continue
    g.setAttribute('x1', x1)
    g.setAttribute('y1', y1)
    g.setAttribute('x2', x2)
    g.setAttribute('y2', y2)
  }

  // 光晕离主体越远，背光面越暗、光泽对比越强；越近越通透
  const closeness = Math.max(0, Math.min(1, 1 - dist / 1100))
  const near = [226, 233, 250]
  const far = [152, 168, 210]
  const t = 1 - closeness
  const darkColor = `rgb(${near.map((v, i) => Math.round(v + (far[i] - v) * t)).join(',')})`
  for (const stop of glossDarkStops) stop.setAttribute('stop-color', darkColor)
}

// 光晕跟随与 3D 倾斜只在有精确指针（鼠标）的设备上启用；触屏上保持静态光效
const HAS_FINE_POINTER = window.matchMedia('(hover: hover) and (pointer: fine)').matches

if (hero && glow && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && HAS_FINE_POINTER) {
  const TAU = 0.18 // 缓动时间常数（秒），越大跟随延迟越明显
  let curX = hero.clientWidth * 0.5
  let curY = 0
  let targetX = curX
  let targetY = curY
  let rafId = null
  let lastTime = 0

  const applyGlow = () => {
    glow.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0) translate(-50%, -50%)`
    heroFx.glowX = curX
    heroFx.glowY = curY
    updateGloss()
  }

  const tickGlow = (now) => {
    const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05)
    lastTime = now
    const k = 1 - Math.exp(-dt / TAU)
    curX += (targetX - curX) * k
    curY += (targetY - curY) * k

    if (Math.abs(targetX - curX) > 0.2 || Math.abs(targetY - curY) > 0.2) {
      applyGlow()
      rafId = requestAnimationFrame(tickGlow)
    } else {
      curX = targetX
      curY = targetY
      applyGlow()
      rafId = null
    }
  }

  window.addEventListener('pointermove', (e) => {
    if (current !== 0) return // 仅在首页屏可见时跟随
    const rect = hero.getBoundingClientRect()
    targetX = e.clientX - rect.left
    targetY = e.clientY - rect.top
    if (rafId === null) {
      lastTime = performance.now()
      rafId = requestAnimationFrame(tickGlow)
    }
  })

  applyGlow()
}

// Logo + 艺术字整体：随鼠标小幅度位移 + 3D 倾斜（立体空间效果）
const tiltTarget = document.querySelector('.hero-brand')

if (tiltTarget && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && HAS_FINE_POINTER) {
  const TILT_TAU = 0.12 // 缓动时间常数（秒），数值越大跟随越慢
  const TILT_MOVE = 12 // 整体最大位移（px）
  const TILT_ANGLE = 8 // 整体最大倾斜角度（deg）
  let targetNx = 0
  let targetNy = 0
  let curNx = 0
  let curNy = 0
  let tiltRaf = null
  let lastTiltTime = 0

  const applyTilt = () => {
    const x = curNx * TILT_MOVE
    const y = curNy * TILT_MOVE
    // 面向鼠标：鼠标在哪一侧，哪一侧就朝观察者方向微微抬起
    const rotateY = -curNx * TILT_ANGLE
    const rotateX = curNy * TILT_ANGLE * 0.8
    // 近大远小：轻微放大，让平面产生柔和的梯形形变
    const scale = 1 + 0.01 * Math.min(1, Math.hypot(curNx, curNy))
    tiltTarget.style.transform = `perspective(700px) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)})`
    heroFx.nx = curNx
    heroFx.ny = curNy
    updateGloss()
  }

  const tickTilt = (now) => {
    const dt = Math.min(Math.max((now - lastTiltTime) / 1000, 0), 0.05)
    lastTiltTime = now
    const k = 1 - Math.exp(-dt / TILT_TAU)
    curNx += (targetNx - curNx) * k
    curNy += (targetNy - curNy) * k

    if (Math.abs(targetNx - curNx) > 0.002 || Math.abs(targetNy - curNy) > 0.002) {
      applyTilt()
      tiltRaf = requestAnimationFrame(tickTilt)
    } else {
      curNx = targetNx
      curNy = targetNy
      applyTilt()
      tiltRaf = null
    }
  }

  const kickTilt = () => {
    if (tiltRaf === null) {
      lastTiltTime = performance.now()
      tiltRaf = requestAnimationFrame(tickTilt)
    }
  }

  window.addEventListener('pointermove', (e) => {
    if (current !== 0) return // 仅在首页屏可见时跟随
    const rect = hero.getBoundingClientRect()
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2
    targetNx = Math.max(-1, Math.min(1, nx))
    targetNy = Math.max(-1, Math.min(1, ny))
    kickTilt()
  })

  // 鼠标离开窗口时缓慢回正
  document.documentElement.addEventListener('pointerleave', () => {
    targetNx = 0
    targetNy = 0
    kickTilt()
  })

  applyTilt()
}

// ---------- 文本内容：加载已保存内容；编辑模式只在验证通过后开放 ----------
applySavedTexts()

// 正文中的网址在非编辑模式下渲染为超链接（编辑模式下保留网址原文便于修改）
const DESC_LINK_LABELS = {
  'https://space.bilibili.com/3546753036978879?spm_id_from=333.337.0.0': '前往b站主页',
  'https://www.bilibili.com/video/BV1GJ411x7h7/?spm_id_from=333.337.search-card.all.click':
    '点我跳转至b站代表作',
  'https://github.com/NingHuaStudio': '前往GitHub主页',
}

function renderDescLinks(el) {
  const text = el.textContent
  if (!/https?:\/\//.test(text)) return
  const nodes = []
  const regex = /https?:\/\/[^\s<>"']+/g
  let last = 0
  let match
  while ((match = regex.exec(text))) {
    if (match.index > last) nodes.push(document.createTextNode(text.slice(last, match.index)))
    const url = match[0]
    const a = document.createElement('a')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.textContent = DESC_LINK_LABELS[url] || url
    nodes.push(a)
    last = match.index + url.length
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)))
  el.replaceChildren(...nodes)
}

if (isEditMode()) {
  enableTextEditing()
  mountEditBadge()
} else {
  document.querySelectorAll('.part-desc').forEach(renderDescLinks)
}

// ---------- part 文字框自适应高度：不设长度限制，碰到下方元素或屏幕底部才变滚动框 ----------
function layoutPartText(panel) {
  if (!panel) return
  const desc = panel.querySelector('.part-desc')
  if (!desc) return

  // 先恢复自然高度再测量
  desc.style.maxHeight = ''
  const panelRect = panel.getBoundingClientRect()
  const panelStyle = getComputedStyle(panel)
  const padBottom = parseFloat(panelStyle.paddingBottom) || 0
  const descRect = desc.getBoundingClientRect()

  let limitBottom = panelRect.bottom - padBottom

  // 底部黑栏：文本不能盖到它
  const bar = panel.querySelector('.part-bar')
  if (bar) {
    limitBottom = Math.min(limitBottom, bar.getBoundingClientRect().top - 20)
  }

  // 子页链接：为链接本身 + 它与文本之间的间距预留空间
  const links = panel.querySelector('.part-links')
  if (links) {
    const linksStyle = getComputedStyle(links)
    const reserved =
      links.getBoundingClientRect().height + (parseFloat(linksStyle.marginTop) || 0)
    limitBottom -= reserved
  }

  const available = Math.max(72, limitBottom - descRect.top)
  desc.style.maxHeight = `${Math.floor(available)}px`
}

function layoutAllParts() {
  panels.forEach((panel) => layoutPartText(panel))
}

// 编辑输入时实时重算
document.addEventListener('input', (e) => {
  const target = e.target
  if (target instanceof Element && target.classList.contains('part-desc')) {
    layoutPartText(target.closest('.part'))
  }
})

window.addEventListener('resize', layoutAllParts)
window.addEventListener('load', layoutAllParts)
requestAnimationFrame(layoutAllParts)

// ---------- 管理员验证：连续点击 Logo 7 次 → 登录弹窗 → 进入编辑模式 ----------
const brandMark = document.querySelector('.brand-mark')
const authDialog = document.getElementById('authDialog')
const authForm = document.getElementById('authForm')
const authUser = document.getElementById('authUser')
const authPass = document.getElementById('authPass')
const authCancel = document.getElementById('authCancel')
const noticeDialog = document.getElementById('noticeDialog')
const noticeText = document.getElementById('noticeText')
const noticeOk = document.getElementById('noticeOk')
const exitDialog = document.getElementById('exitDialog')
const exitCancel = document.getElementById('exitCancel')
const exitConfirm = document.getElementById('exitConfirm')

// 站内提示弹窗
function showNotice(message) {
  if (!noticeDialog || !noticeText) return
  noticeText.textContent = message
  if (noticeDialog.open) noticeDialog.close()
  noticeDialog.showModal()
  if (noticeOk) noticeOk.focus()
}

if (noticeOk && noticeDialog) {
  noticeOk.addEventListener('click', () => noticeDialog.close())
  noticeDialog.addEventListener('click', (e) => {
    if (e.target === noticeDialog) noticeDialog.close()
  })
}

const ADMIN_USER = 'Allenwkl'
const ADMIN_PASS = 'allenrobin123'
const LOGO_CLICKS_NEEDED = 7
const EXIT_CLICKS_NEEDED = 3
const CLICK_RESET_MS = 1500
const TRUSTED_KEY = 'ninghun:trusted-device:v1'

// 同一设备首次密码登录成功后记住，之后免密码进入
function isTrustedDevice() {
  try {
    return localStorage.getItem(TRUSTED_KEY) === '1'
  } catch {
    return false
  }
}

function setTrustedDevice() {
  try {
    localStorage.setItem(TRUSTED_KEY, '1')
  } catch {
    // 存储不可用时忽略
  }
}

function enterEditMode() {
  setEditMode(true)
  enableTextEditing()
  mountEditBadge()
  showNotice('Allen不emo，欢迎回家')
}

// 退出编辑模式确认弹窗
if (exitDialog) {
  if (exitCancel) exitCancel.addEventListener('click', () => exitDialog.close())
  if (exitConfirm) {
    exitConfirm.addEventListener('click', () => {
      exitDialog.close()
      setEditMode(false)
      location.reload()
    })
  }
  exitDialog.addEventListener('click', (e) => {
    if (e.target === exitDialog) exitDialog.close()
  })
}

if (brandMark) {
  let logoClicks = 0
  let clickResetTimer = null

  brandMark.addEventListener('click', () => {
    const inEdit = isEditMode()
    logoClicks += 1
    clearTimeout(clickResetTimer)

    const needed = inEdit ? EXIT_CLICKS_NEEDED : LOGO_CLICKS_NEEDED
    if (logoClicks >= needed) {
      logoClicks = 0

      if (inEdit) {
        // 编辑模式下连点 3 次：询问是否退出编辑模式
        if (exitDialog && !exitDialog.open) exitDialog.showModal()
        return
      }

      // 登录：本设备已信任则直接进入编辑模式，无需密码
      if (isTrustedDevice()) {
        enterEditMode()
        return
      }

      if (authDialog && authForm) {
        authUser.value = ''
        authPass.value = ''
        if (!authDialog.open) authDialog.showModal()
        authUser.focus()
      }
      return
    }

    clickResetTimer = setTimeout(() => {
      logoClicks = 0
    }, CLICK_RESET_MS)
  })
}

if (authDialog && authForm) {
  authForm.addEventListener('submit', (e) => {
    e.preventDefault()
    if (authUser.value === ADMIN_USER && authPass.value === ADMIN_PASS) {
      authDialog.close()
      setTrustedDevice() // 记住此设备，后续免密码
      enterEditMode()
    } else {
      showNotice('密码或用户名错误')
      authPass.select()
    }
  })

  authCancel.addEventListener('click', () => authDialog.close())

  // 点击遮罩关闭
  authDialog.addEventListener('click', (e) => {
    if (e.target === authDialog) authDialog.close()
  })
}

// ---------- part 文字解码动效：随机乱码 → 迅速从左往右还原成文字（每次滑入重播） ----------
const DECODE_CHARS = '01!<>-_\\/[]{}=+*^?#$%&ABCDEFGHJKLMNPQRSTUVWXYZ'
const decodeReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const decodeStates = new WeakMap()

function decodeElement(el, startDelay = 0) {
  // 编辑模式下文字保持静止，避免干扰编辑
  if (decodeReducedMotion || isEditMode()) return
  // 正在编辑中的元素不打断用户输入
  if (el.getAttribute('contenteditable') === 'true') return
  if (document.activeElement && (document.activeElement === el || el.contains(document.activeElement))) return

  const existing = decodeStates.get(el)
  // 若上一次解码仍在进行，沿用原来的目标文字，避免把乱码当成新内容
  const finalText = existing && existing.active ? existing.final : el.textContent
  if (!finalText || !finalText.trim()) return

  const chars = Array.from(finalText)
  const total = chars.length
  const duration = Math.min(1100, Math.max(480, total * 18))
  const startTime = performance.now() + startDelay

  const state = existing || {}
  state.final = finalText
  state.active = true
  state.token = (state.token || 0) + 1
  const token = state.token
  if (state.raf) cancelAnimationFrame(state.raf)
  decodeStates.set(el, state)

  const scramble = (revealedCount) => {
    let out = ''
    let count = 0
    for (const ch of chars) {
      if (/\s/.test(ch)) {
        out += ch
        continue
      }
      if (count < revealedCount) out += ch
      else out += DECODE_CHARS[Math.floor(Math.random() * DECODE_CHARS.length)]
      count += 1
    }
    return out
  }

  const render = (now) => {
    if (state.token !== token) return
    // 用户中途点击进入编辑：立刻还原文字并结束动效
    if (document.activeElement && (document.activeElement === el || el.contains(document.activeElement))) {
      el.textContent = finalText
      state.active = false
      state.raf = null
      return
    }
    if (now < startTime) {
      el.textContent = scramble(0)
      state.raf = requestAnimationFrame(render)
      return
    }
    const t = Math.min(1, (now - startTime) / duration)
    if (t >= 1) {
      el.textContent = finalText
      state.active = false
      state.raf = null
      return
    }
    // 匀速从左往右逐个还原，让整段文字都有明显的解码过程
    const revealed = Math.floor(t * total)
    el.textContent = scramble(revealed)
    state.raf = requestAnimationFrame(render)
  }

  el.textContent = scramble(0)
  state.raf = requestAnimationFrame(render)

  // 兜底：若页面被后台/预览环境暂停了动画帧，定时器到点直接还原文字
  clearTimeout(state.fallbackTimer)
  state.fallbackTimer = setTimeout(() => {
    if (state.token !== token || !state.active) return
    el.textContent = finalText
    state.active = false
    if (state.raf) cancelAnimationFrame(state.raf)
    state.raf = null
  }, Math.max(0, startTime + duration - performance.now()) + 250)
}

function decodePart(panel) {
  if (!panel || decodeReducedMotion || isEditMode()) return
  // 只让序号、中文小标题、英文翻译做解码动效；自己编写的正文小字（part-desc）保持静止
  const els = panel.querySelectorAll('.part-index, .part-title, .part-en')
  els.forEach((el, i) => decodeElement(el, i * 45))
}

function setCurrent(index) {
  const prev = current
  current = index
  if (index === 0 && prev !== 0) replayHeroAnimation()
  if (index > 0) decodePart(panels[index])
}

function syncCurrent() {
  const h = window.innerHeight
  const next = Math.max(0, Math.min(panels.length - 1, Math.round(window.scrollY / h)))
  if (next !== current) setCurrent(next)
}

function goTo(index) {
  const target = Math.max(0, Math.min(panels.length - 1, index))
  if (target === current) return
  setCurrent(target)
  locked = true
  panels[current].scrollIntoView({ behavior: 'smooth' })
  clearTimeout(unlockTimer)
  unlockTimer = setTimeout(() => {
    locked = false
    syncCurrent()
  }, 700)
}

// 判断鼠标是否位于可滚动文本区域内且还能朝该方向滚动（此时让原生滚轮生效）
function canScrollInside(target, deltaY) {
  let el = target instanceof Element ? target : null
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el)
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true
      if (deltaY < 0 && el.scrollTop > 0) return true
    }
    el = el.parentElement
  }
  return false
}

// 滚轮 / 触控板：一次手势只走一格
let wheelIdleTimer = null
window.addEventListener(
  'wheel',
  (e) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
    if (canScrollInside(e.target, e.deltaY)) return // 模块内文本可滚动时优先内部滚动
    e.preventDefault()

    if (locked) {
      // 惯性滚动阶段：持续延长锁定，直到滚动事件停下来
      clearTimeout(wheelIdleTimer)
      wheelIdleTimer = setTimeout(() => {
        locked = false
        syncCurrent()
      }, 180)
      return
    }

    if (Math.abs(e.deltaY) < 4) return
    goTo(current + (e.deltaY > 0 ? 1 : -1))
  },
  { passive: false },
)

// 键盘：方向键 / PageUp / PageDown / 空格 / Home / End
window.addEventListener('keydown', (e) => {
  // 正在编辑文本或输入框内输入时不拦截按键
  if (
    e.target instanceof Element &&
    e.target.closest('[contenteditable="true"], input, textarea, select')
  ) {
    return
  }
  const key = e.key
  if (['ArrowDown', 'PageDown', ' '].includes(key)) {
    e.preventDefault()
    if (locked) return
    goTo(current + 1)
  } else if (['ArrowUp', 'PageUp'].includes(key)) {
    e.preventDefault()
    if (locked) return
    goTo(current - 1)
  } else if (key === 'Home') {
    e.preventDefault()
    goTo(0)
  } else if (key === 'End') {
    e.preventDefault()
    goTo(panels.length - 1)
  }
})

// 滚动条拖动 / 触摸滑动后同步当前位置（程序化滚动期间由 goTo 负责）
window.addEventListener(
  'scroll',
  () => {
    if (!locked) syncCurrent()
  },
  { passive: true },
)

syncCurrent()
scheduleHeroFallback()
