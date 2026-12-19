import './page.css'
import './edit.css'
import './photowall.css'
import { applySavedTexts, enableTextEditing } from './edit-texts.js'
import { isEditMode, mountEditBadge } from './edit-mode.js'
import { defaultPhotos } from './photowall-data.js'

// 照片墙：照片导入/删除/移动/缩放仅在编辑模式下开放；相框数据（位置、大小）保存在本地 IndexedDB
const DB_NAME = 'ninghun-photowall'
const STORE = 'photos'

const board = document.getElementById('photoBoard')
const empty = document.getElementById('photoEmpty')
const countEl = document.getElementById('photoCount')
const fileInput = document.getElementById('photoInput')
const importBtn = document.getElementById('photoImportBtn')

const editing = isEditMode()

let photos = []
let db = null
let topZ = 1

const randomBetween = (min, max) => min + Math.random() * (max - min)
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

function openDB() {
  return new Promise((resolve) => {
    if (!('indexedDB' in window)) return resolve(null)
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const database = req.result
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
  })
}

function dbAll() {
  return new Promise((resolve) => {
    if (!db) return resolve([])
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => resolve([])
  })
}

function dbPut(photo) {
  if (!db) return
  try {
    db.transaction(STORE, 'readwrite').objectStore(STORE).put({ ...photo })
  } catch {
    // 存不下时仅本次会话显示
  }
}

function dbDelete(id) {
  if (!db) return
  try {
    db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id)
  } catch {
    // 忽略
  }
}

// 默认放置位置（尽量不与已有相框重叠）
function pickPosition() {
  const rect = board.getBoundingClientRect()
  const bw = Math.max(rect.width, 320)
  const bh = Math.max(rect.height, 360)
  const frameW = Math.min(360, Math.max(240, bw * 0.22))
  const frameH = frameW * 0.78
  const margin = 18

  let best = null
  let bestDist = -1
  const attempts = photos.length === 0 ? 1 : 40
  for (let i = 0; i < attempts; i++) {
    const px = randomBetween(margin, Math.max(margin + 1, bw - frameW - margin))
    const py = randomBetween(margin, Math.max(margin + 1, bh - frameH - margin))
    let minDist = Infinity
    for (const p of photos) {
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.w !== 'number') continue
      const nx = (p.x / 100) * bw + p.w / 2
      const ny = (p.y / 100) * bh + (p.w * 0.78) / 2
      const dist = Math.hypot(nx - (px + frameW / 2), ny - (py + frameH / 2))
      if (dist < minDist) minDist = dist
    }
    if (minDist > bestDist) {
      bestDist = minDist
      best = { px, py }
    }
  }
  return {
    x: +((best.px / bw) * 100).toFixed(2),
    y: +((best.py / bh) * 100).toFixed(2),
  }
}

// 补齐旧数据的默认位置/大小/角度
function ensureLayout(photo) {
  let changed = false
  if (typeof photo.x !== 'number' || typeof photo.y !== 'number') {
    const pos = pickPosition()
    photo.x = pos.x
    photo.y = pos.y
    changed = true
  }
  if (typeof photo.w !== 'number') {
    photo.w = 300
    changed = true
  }
  if (typeof photo.rot !== 'number') {
    photo.rot = +(Math.random() * 4 - 2).toFixed(1)
    changed = true
  }
  if (typeof photo.z !== 'number') {
    photo.z = topZ
    changed = true
  }
  topZ = Math.max(topZ, photo.z + 1)
  if (changed) dbPut(photo)
}

function attachInteractions(frame, photo) {
  // 拖动移动
  frame.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.photo-remove, .photo-resize')) return
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const rect = board.getBoundingClientRect()
    const startLeft = (photo.x / 100) * rect.width
    const startTop = (photo.y / 100) * rect.height

    photo.z = topZ++
    frame.style.zIndex = String(photo.z)
    frame.classList.add('is-dragging')

    const onMove = (ev) => {
      const nx = startLeft + (ev.clientX - startX)
      const ny = startTop + (ev.clientY - startY)
      photo.x = +clamp((nx / rect.width) * 100, -2, 96).toFixed(2)
      photo.y = +clamp((ny / rect.height) * 100, -2, 94).toFixed(2)
      frame.style.left = `${photo.x}%`
      frame.style.top = `${photo.y}%`
    }
    const onUp = () => {
      frame.classList.remove('is-dragging')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      dbPut(photo) // 实时保存
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  })

  // 右下角手柄缩放
  const handle = frame.querySelector('.photo-resize')
  if (handle) {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      const startX = e.clientX
      const startW = frame.offsetWidth
      const maxW = Math.max(220, board.clientWidth * 0.92)
      try {
        handle.setPointerCapture?.(e.pointerId)
      } catch {
        // 指针不可捕获时忽略
      }

      const onMove = (ev) => {
        const w = clamp(startW + (ev.clientX - startX), 150, maxW)
        photo.w = Math.round(w)
        frame.style.width = `${photo.w}px`
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        dbPut(photo) // 实时保存
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    })
  }
}

function createFrame(photo) {
  const frame = document.createElement('figure')
  frame.className = editing ? 'photo-frame is-editable' : 'photo-frame'
  frame.dataset.id = photo.id
  frame.style.left = `${photo.x}%`
  frame.style.top = `${photo.y}%`
  frame.style.width = `${photo.w}px`
  frame.style.zIndex = String(photo.z)
  frame.style.setProperty('--rot', `${photo.rot}deg`)

  const mat = document.createElement('div')
  mat.className = 'photo-mat'

  const img = document.createElement('img')
  img.src = photo.dataUrl
  img.alt = photo.name || '照片'
  img.loading = 'lazy'
  img.draggable = false
  mat.append(img)
  frame.append(mat)

  if (editing) {
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'photo-remove'
    remove.setAttribute('aria-label', '移除这张照片')
    remove.textContent = '×'
    frame.append(remove)
    remove.addEventListener('click', () => {
      photos = photos.filter((p) => p.id !== photo.id)
      dbDelete(photo.id)
      frame.remove()
      updateMeta()
      // 记录已初始化过默认照片，避免删除全部后刷新又被填回
      try {
        localStorage.setItem('ninghun:photowall:seeded', '1')
      } catch {
        // 忽略
      }
    })

    const resize = document.createElement('div')
    resize.className = 'photo-resize'
    resize.title = '拖动缩放'
    frame.append(resize)
  }

  if (editing) attachInteractions(frame, photo)
  return frame
}

function updateMeta() {
  empty.hidden = photos.length > 0
  countEl.textContent = photos.length > 0 ? `共 ${photos.length} 张` : ''
}

function render() {
  board.querySelectorAll('.photo-frame').forEach((el) => el.remove())
  photos.forEach((photo) => {
    ensureLayout(photo)
    board.append(createFrame(photo))
  })
  updateMeta()
}

// 窄屏（手机）布局标记：与 CSS 断点一致。窄板空间紧张，所有相框都参与避让；
// 桌面宽板只在越界时修正，保留原有摆放（包括有意的少量重叠）。
const NARROW_LAYOUT = window.matchMedia('(max-width: 720px)')

// 显示级防护：把相框位置收进板面范围，避免窄屏（手机）上伸出屏幕边缘；
// 窄屏下所有相框两两避让、自动向下错开，保证内容不被遮挡；墙板高度不够时
// 允许超出墙板底部（页面可滚动，木纹背景通铺，视觉连续）。
// 只改显示与内存值，不写回数据库。
function relayoutFramesInView() {
  const rect = board.getBoundingClientRect()
  if (rect.width < 10 || rect.height < 10) return
  const els = Array.from(board.querySelectorAll('.photo-frame'))
  const rectOf = (el) => {
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
  }
  const intersects = (a, b) =>
    a.left < b.right - 8 && b.left < a.right - 8 && a.top < b.bottom - 8 && b.top < a.bottom - 8
  const placedRects = new Map()
  els.forEach((el) => placedRects.set(el, rectOf(el)))
  for (const el of els) {
    const photo = photos.find((p) => p.id === el.dataset.id)
    if (!photo) continue
    const maxX = Math.max(0, ((rect.width - el.offsetWidth) / rect.width) * 100)
    const maxY = Math.max(0, ((rect.height - el.offsetHeight) / rect.height) * 100)
    const x = +clamp(photo.x, 0, maxX).toFixed(2)
    const y = +clamp(photo.y, 0, maxY).toFixed(2)
    if (!NARROW_LAYOUT.matches && x === photo.x && y === photo.y) continue // 桌面且在板内：不动
    photo.x = x
    photo.y = y
    el.style.left = `${x}%`
    el.style.top = `${y}%`
    // 向下错开直到不与任何已放置的相框重叠
    for (let guard = 0; guard < els.length + 4; guard++) {
      const current = rectOf(el)
      const hit = els.find((other) => other !== el && intersects(current, placedRects.get(other)))
      if (!hit) break
      const nextY = +(((placedRects.get(hit).bottom - rect.top + 14) / rect.height) * 100).toFixed(2)
      if (nextY <= photo.y) break
      photo.y = nextY
      el.style.top = `${nextY}%`
    }
    placedRects.set(el, rectOf(el))
  }
}

// 窗口尺寸变化（含旋转屏幕）时重新收拢位置
window.addEventListener('resize', relayoutFramesInView)

async function addFiles(fileList) {
  const files = Array.from(fileList).filter((file) => file.type.startsWith('image/'))
  for (const file of files) {
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(file)
    })
    if (!dataUrl) continue

    const bw = board.clientWidth || 1000
    const pos = pickPosition()
    const photo = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      dataUrl,
      createdAt: Date.now(),
      x: pos.x,
      y: pos.y,
      w: Math.round(Math.min(360, Math.max(240, bw * 0.22))),
      rot: +(Math.random() * 4 - 2).toFixed(1), // -2° ~ 2°
      z: topZ++,
    }
    photos.push(photo)
    dbPut(photo)
    board.append(createFrame(photo))
    updateMeta()
    relayoutFramesInView()
  }
}

// 文本：加载已保存内容，编辑模式下可编辑
applySavedTexts()

if (editing) {
  importBtn.hidden = false
  empty.textContent = '还没有照片，点击「导入照片」或把图片拖到这里。'
  enableTextEditing()
  mountEditBadge()

  fileInput.addEventListener('change', async () => {
    await addFiles(fileInput.files)
    fileInput.value = ''
  })

  // 拖拽导入
  ;['dragenter', 'dragover'].forEach((type) => {
    board.addEventListener(type, (e) => {
      e.preventDefault()
    })
  })
  ;['dragleave', 'drop'].forEach((type) => {
    board.addEventListener(type, (e) => {
      e.preventDefault()
    })
  })
  board.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files)
  })
} else {
  // 非编辑模式：阻止拖入图片时浏览器直接打开图片
  window.addEventListener('dragover', (e) => e.preventDefault())
  window.addEventListener('drop', (e) => e.preventDefault())
}

// 初始化
;(async () => {
  db = await openDB()
  photos = (await dbAll()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))

  // 首次访问且本地没有任何照片：写入内置默认照片
  if (photos.length === 0) {
    let seeded = false
    try {
      seeded = localStorage.getItem('ninghun:photowall:seeded') === '1'
    } catch {
      seeded = false
    }
    if (!seeded) {
      photos = defaultPhotos.map((p) => ({ ...p }))
      photos.forEach((p) => dbPut(p))
      try {
        localStorage.setItem('ninghun:photowall:seeded', '1')
      } catch {
        // 忽略
      }
    }
  }

  render()
  relayoutFramesInView()
})()
