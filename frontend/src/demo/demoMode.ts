/** デモ中に、データベースの代わりに応答するもの */
export type DemoFetch = typeof fetch

// 記録はこの中のメモリーにだけある。再読み込みすると消え、デモも終わる
let current: DemoFetch | null = null

export const getDemoFetch = (): DemoFetch | null => current

export const setDemoFetch = (demoFetch: DemoFetch | null) => {
  current = demoFetch
}
