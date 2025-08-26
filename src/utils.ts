export function formatDate(iso: string): string {
  try {
    const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''))
    return d.toLocaleDateString('fr-FR', { year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    return iso
  }
}

export function relativeDaysFromToday(iso: string): number | null {
  try {
    const today = new Date()
    const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''))
    const diff = Math.round((d.getTime() - new Date(today.toDateString()).getTime()) / (1000*60*60*24))
    return diff
  } catch {
    return null
  }
}