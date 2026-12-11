/**
 * Read-only toegang tot planbord-mededelingen.
 * Bron: instellingen.key = planning_mededelingen_v1 (zelfde als ERP).
 * Nooit upsert/update vanuit de buitendienst-app — RLS laat schrijven toe,
 * de UI van binnendienst is de enige schrijver.
 */

export const MEDEDELINGEN_INSTELLINGEN_KEY = 'planning_mededelingen_v1'
export const DEFAULT_ORG_ID = 'a0000000-0000-0000-0000-000000000001'
const MAX_TEKST_LENGTH = 4000

function parseLocalDate(s) {
  const str = String(s ?? '').trim().slice(0, 10)
  if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null
  const [y, m, d] = str.split('-').map(Number)
  const x = new Date(y, m - 1, d)
  return Number.isNaN(x.getTime()) ? null : x
}

function dateOnlyMs(d) {
  const s = typeof d === 'string' ? d.trim() : ''
  const datePart = s.slice(0, 10)
  if (s && /^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parsed = parseLocalDate(datePart)
    if (parsed) return parsed.getTime()
  }
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x.getTime()
}

export function parseMededelingenValue(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

export function normalizeMededelingItem(item) {
  if (!item || typeof item !== 'object') return null
  const datumVan = String(item.datum_van ?? '').trim()
  let tekst = String(item.tekst ?? '').trim()
  if (!datumVan || !tekst) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datumVan)) return null
  if (tekst.length > MAX_TEKST_LENGTH) tekst = tekst.slice(0, MAX_TEKST_LENGTH)
  const datumTot = String(item.datum_tot ?? '').trim()
  const createdAt = String(item.created_at ?? '').trim() || new Date().toISOString()
  const id = String(item.id ?? '').trim()
  if (!id) return null
  return {
    id,
    datum_van: datumVan,
    datum_tot: datumTot && /^\d{4}-\d{2}-\d{2}$/.test(datumTot) ? datumTot : '',
    tekst,
    created_at: createdAt,
  }
}

export function normalizeAndSortMededelingen(list) {
  const byId = new Map()
  ;(Array.isArray(list) ? list : []).forEach((item) => {
    const n = normalizeMededelingItem(item)
    if (!n) return
    byId.set(n.id, n)
  })
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )
}

/** Inclusive date range: datum_van ≤ day ≤ (datum_tot || datum_van). dayYmd = YYYY-MM-DD. */
export function mededelingenForDay(list, dayYmd) {
  const dayMs = dateOnlyMs(dayYmd)
  if (!Number.isFinite(dayMs)) return []
  return (list || []).filter((m) => {
    const vanMs = dateOnlyMs(m.datum_van)
    if (!Number.isFinite(vanMs)) return false
    const totMs = dateOnlyMs(m.datum_tot || m.datum_van)
    return dayMs >= vanMs && dayMs <= totMs
  })
}

/**
 * Alleen SELECT van de mededelingen-rij van deze tenant.
 * Haalt geen andere instellingen-keys op.
 */
export async function fetchPlanningMededelingen(supabase, organisatieId) {
  const orgId = organisatieId || DEFAULT_ORG_ID
  const { data, error } = await supabase
    .from('instellingen')
    .select('value')
    .eq('organisatie_id', orgId)
    .eq('key', MEDEDELINGEN_INSTELLINGEN_KEY)
    .maybeSingle()
  if (error) throw error
  return normalizeAndSortMededelingen(parseMededelingenValue(data?.value))
}
