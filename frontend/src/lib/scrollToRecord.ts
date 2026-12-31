/**
 * グラフで選んだ記録が一覧の見えない所にあるとき、一覧の中だけを動かして見せる。
 * 一覧が単独でスクロールしない配置では、画面ごと動くのを避けて何もしない。
 */
export function scrollToRecord(
  list: HTMLElement | null,
  recordId: string | null,
) {
  if (!list || recordId == null || list.scrollHeight <= list.clientHeight) {
    return
  }
  const row = list.querySelector(`[data-record-id="${CSS.escape(recordId)}"]`)
  if (!row) return
  const listRect = list.getBoundingClientRect()
  const rowRect = row.getBoundingClientRect()
  if (rowRect.top >= listRect.top && rowRect.bottom <= listRect.bottom) return
  list.scrollTo({
    top:
      list.scrollTop +
      (rowRect.top - listRect.top) -
      (listRect.height - rowRect.height) / 2,
    behavior: 'smooth',
  })
}
