import { useEffect, useState } from 'react'
import { todayISODate } from '@/features/records/utils/unitPrice'

/** 戻ってきたときと、記録する前に必ずある操作のとき */
const WINDOW_EVENTS = ['focus', 'pageshow', 'pointerdown', 'keydown'] as const

/** 今日の日付。開いたまま日をまたいでも新しい日付になる */
export function useToday(): string {
  const [today, setToday] = useState(todayISODate)
  useEffect(() => {
    const update = () => setToday(todayISODate())
    for (const type of WINDOW_EVENTS) window.addEventListener(type, update, true)
    document.addEventListener('visibilitychange', update)
    return () => {
      for (const type of WINDOW_EVENTS) {
        window.removeEventListener(type, update, true)
      }
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return today
}
