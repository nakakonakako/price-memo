/**
 * スマホの「戻る」で、アプリを離れずに一番手前の画面を閉じるための管理。
 *
 * 開いている画面（詳細やダイアログ）の数だけ履歴を足しておき、「戻る」で減った分を閉じる。
 * 画面のボタンで閉じたときは、余った履歴を取り除く
 */
export type BackLayer = { close: () => void }

const layers: BackLayer[] = []
/** 余った履歴を取り除いている間は、その popstate を「戻る」として扱わない */
let removing = false
let syncQueued = false
let installed = false

function historyDepth(): number {
  const state = history.state as { backLayers?: number } | null
  return state?.backLayers ?? 0
}

function syncHistory() {
  if (!installed || removing) return
  const depth = historyDepth()
  if (depth > layers.length) {
    removing = true
    history.go(layers.length - depth)
    return
  }
  for (let next = depth + 1; next <= layers.length; next += 1) {
    // スクロールの位置は画面の側で戻すので、ブラウザには動かさせない
    history.scrollRestoration = 'manual'
    history.pushState({ ...history.state, backLayers: next }, '')
  }
}

/** 閉じてすぐ別の画面を開いたときに履歴を行き来しないよう、まとめて合わせる */
function queueSync() {
  if (syncQueued) return
  syncQueued = true
  queueMicrotask(() => {
    syncQueued = false
    syncHistory()
  })
}

function handlePopState() {
  if (removing) removing = false
  else layers.slice(historyDepth()).reverse().forEach((layer) => layer.close())
  // 保存中などで閉じなかった画面があれば、履歴を足し直す
  setTimeout(syncHistory)
}

/** 起動時に1度だけ呼ぶ。再読み込みの前に足した履歴が残っていれば取り除く */
export function installBackLayers() {
  installed = true
  removing = false
  window.addEventListener('popstate', handlePopState)
  syncHistory()
  return () => {
    installed = false
    window.removeEventListener('popstate', handlePopState)
  }
}

export function addBackLayer(layer: BackLayer, behind = false) {
  if (behind) layers.unshift(layer)
  else layers.push(layer)
  queueSync()
  return () => {
    layers.splice(layers.indexOf(layer), 1)
    queueSync()
  }
}
