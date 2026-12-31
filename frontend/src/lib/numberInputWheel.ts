/**
 * 数字の欄を選んだまま画面をスクロールすると、ブラウザが値を1つずつ変えてしまう。
 * 気づかずに違う値段を記録しないよう、回し始めたら欄の選択を外す
 */
export function installNumberInputWheelGuard(target: Document = document) {
  const onWheel = () => {
    const el = target.activeElement
    if (el instanceof HTMLInputElement && el.type === 'number') el.blur()
  }
  target.addEventListener('wheel', onWheel, { capture: true, passive: true })
  return () => target.removeEventListener('wheel', onWheel, { capture: true })
}
