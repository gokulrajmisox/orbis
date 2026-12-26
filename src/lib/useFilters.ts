import {useSearchParams} from 'react-router-dom'
export function useFilters() {
  const [params, set] = useSearchParams()
  const get = (field: string) => params.get(field) ?? ''
  function update(field: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(field, value)
    else next.delete(field)
    if (!['page', 'open', 'historyPage'].includes(field)) next.delete('page')
    if (['from', 'to', 'accountId'].includes(field)) {
      next.delete('runId')
      next.delete('historyPage')
    }
    set(next, { replace: true })
  }
  return {
    get,
    update,
    page: Math.min(100000, Math.max(1, Math.floor(Number(get('page'))) || 1)),
    clear: () => set({}, { replace: true }),
  }
}
