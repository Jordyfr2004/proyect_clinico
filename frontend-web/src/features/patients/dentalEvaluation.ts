import { z } from 'zod'
import { apiClient } from '../../services/apiClient'
import { toothDrafts, type Odontogram, type JsonObject } from './odontogramService'

export const dentalConditions = [
  ['sano', 'Sano', 'S'], ['caries', 'Caries', 'C'], ['restauracion', 'Restauración', 'R'],
  ['ausente', 'Ausente', 'A'], ['fractura', 'Fractura', 'F'], ['sellante', 'Sellante', 'Se'],
  ['corona', 'Corona', 'Co'], ['protesis', 'Prótesis', 'P'], ['implante', 'Implante', 'I'],
  ['endodoncia', 'Endodoncia', 'En'], ['extraccion', 'Extracción registrada', 'Ex'], ['pendiente', 'Evaluación pendiente', '?'],
] as const
const findingSchema = z.object({ id: z.string(), condition: z.string(), category: z.enum(['hallazgo', 'existente', 'propuesto']), surface: z.string() })
const toothSchema = z.object({ note: z.string().nullish().transform((v) => v ?? ''), findings: z.array(findingSchema) })
export const evaluationSchema = z.object({
  dentition: z.enum(['permanente', 'temporal', 'mixta']),
  note: z.string().nullish().transform((v) => v ?? ''),
  teeth: z.union([z.record(z.string(), toothSchema), z.array(z.never())]).transform((value) => Array.isArray(value) ? {} : value),
})
export type Evaluation = z.infer<typeof evaluationSchema>
export type Finding = z.infer<typeof findingSchema>
export const categories = { hallazgo: 'Hallazgo clínico', existente: 'Tratamiento existente', propuesto: 'Tratamiento propuesto' }
export const wholeConditions = ['ausente', 'implante', 'protesis', 'extraccion', 'endodoncia', 'corona']
export const conditionLabel = (id: string) => dentalConditions.find((c) => c[0] === id)?.[1] ?? id
export function evaluationOf(datos: Odontogram['datos']): Evaluation {
  if (!Array.isArray(datos) && datos.dental_v2) return evaluationSchema.parse(datos.dental_v2)
  return { dentition: 'permanente', note: '', teeth: Object.fromEntries(Object.entries(toothDrafts(datos)).map(([piece, tooth]) => [piece, {
    note: tooth.note, findings: [{ id: '00000000-0000-4000-8000-' + piece.padStart(12, '0'), condition: tooth.condition, category: 'hallazgo', surface: 'pieza' }],
  }])) }
}
export function surfaces(piece: number) {
  const q = Math.floor(piece / 10)
  return ['pieza', 'mesial', 'distal', 'vestibular', [1, 2, 5, 6].includes(q) ? 'palatina' : 'lingual', piece % 10 <= 3 ? 'incisal' : 'oclusal']
}
export function quadrants(dentition: Evaluation['dentition']) {
  const groups = dentition === 'permanente' ? [1, 2, 4, 3] : dentition === 'temporal' ? [5, 6, 8, 7] : [1, 2, 5, 6, 8, 7, 4, 3]
  return groups.map((q) => {
    const count = q < 5 ? 8 : 5
    const pieces = Array.from({ length: count }, (_, i) => q * 10 + i + 1)
    return { q, pieces: [1, 4, 5, 8].includes(q) ? pieces.reverse() : pieces }
  })
}
const revisionSchema = z.object({
  id: z.string(), secuencia: z.number().nullish(), orden_documentado: z.boolean().optional(), paciente_id: z.string(), profesional_nombre: z.string().nullable(), evaluada_en: z.string().nullable(),
  origen: z.string(), cita_id: z.string().nullish(), datos: z.union([z.record(z.string(), z.json()), z.array(z.json())]),
  cambios: z.array(z.object({ pieza: z.string(), antes: z.json(), despues: z.json() })),
})
export type DentalRevision = z.infer<typeof revisionSchema>
const pageSchema = z.object({ data: z.array(revisionSchema.omit({ datos: true })), current_page: z.number(), last_page: z.number(), total: z.number() })
export async function getDentalHistory(patientId: string, page = 1, piece?: number, signal?: AbortSignal) {
  const { data } = await apiClient.get('/odontogramas/paciente/' + encodeURIComponent(patientId) + '/revisiones', { params: { page, ...(piece ? { pieza: String(piece) } : {}) }, signal })
  const result = pageSchema.parse(data)
  if (result.data.some((r) => r.paciente_id !== patientId)) throw new Error('Paciente incorrecto')
  return result
}
export async function getDentalRevision(patientId: string, id: string, signal?: AbortSignal) {
  const { data } = await apiClient.get('/odontogramas/paciente/' + encodeURIComponent(patientId) + '/revisiones/' + encodeURIComponent(id), { signal })
  return z.object({ data: revisionSchema.extend({ paciente_id: z.literal(patientId), id: z.literal(id) }) }).parse(data).data
}
export async function confirmEvaluation(patientId: string, datos: JsonObject, revision: string, requestId: string, citaId: string | null) {
  const { data } = await apiClient.post('/odontogramas/paciente/' + encodeURIComponent(patientId) + '/revisiones', { datos, revision_base: revision, solicitud_id: requestId, cita_id: citaId })
  return z.object({ data: z.object({ id: z.string(), paciente_id: z.literal(patientId), datos: z.record(z.string(), z.json()), revision: z.string(), updated_at: z.string(), actualizado_por: z.object({ name: z.string() }) }) }).parse(data).data
}
export function differences(a: Evaluation, b: Evaluation) {
  return [...new Set([...Object.keys(a.teeth), ...Object.keys(b.teeth)])].sort((x, y) => Number(x) - Number(y)).flatMap((piece) => {
    const before = a.teeth[piece]; const after = b.teeth[piece]
    if (JSON.stringify(before) === JSON.stringify(after)) return []
    return [{ piece, before, after }]
  })
}

export function findingDifferences(before: Finding[] = [], after: Finding[] = []) {
  const old = new Map(before.map((finding) => [finding.id, finding]))
  const current = new Map(after.map((finding) => [finding.id, finding]))
  return [...new Set([...old.keys(), ...current.keys()])].flatMap((id) => {
    const previous = old.get(id); const next = current.get(id)
    if (JSON.stringify(previous) === JSON.stringify(next)) return []
    return [{ id, status: !previous ? 'Agregado' : !next ? 'Retirado' : 'Modificado', previous, next }]
  })
}
