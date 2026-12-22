const KEY = 'cfm-last-backup'
export function getLastBackup(): string | null { try { return localStorage.getItem(KEY) } catch { return null } }
export function setLastBackup(iso: string) { try { localStorage.setItem(KEY, iso) } catch { /* sin almacenamiento */ } }
export function daysSince(iso: string | null, today: string): number | null {
  if (!iso) return null
  return Math.floor((new Date(today + 'T12:00:00').getTime() - new Date(iso.slice(0, 10) + 'T12:00:00').getTime()) / 86_400_000)
}
