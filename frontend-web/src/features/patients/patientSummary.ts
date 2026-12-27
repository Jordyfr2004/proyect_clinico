import { dentalTime } from './dentalDates'
import { clinicDateKey } from '../../utils/displayFormat'
import { appointmentLink } from '../agenda/appointmentLink'
import type { ClinicalHistory } from '../clinical-history/clinicalHistoryService'
import type { Odontogram } from './odontogramService'
import type { Activity } from '../activities/activityService'
import type { Evidence } from '../evidence/evidenceService'
import type { ClinicalAppointment } from './patientAppointments'

const two = (value: number) => String(value).padStart(2, '0')
/** Fecha local `YYYY-MM-DD` (misma convención que Agenda). */
export const localDateKey = (date = new Date()) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
const sortKey = (record: { fecha: string | null; hora_inicio?: string | null }) => `${record.fecha?.slice(0, 10) ?? ''} ${record.hora_inicio?.slice(0, 5) ?? ''}`

/** Citas próximas: programadas o pendientes desde hoy, de la más cercana a la más lejana. */
export function upcomingAppointments(records: ClinicalAppointment[], today: string): ClinicalAppointment[] {
  return records
    .filter((record) => record.fecha && record.fecha.slice(0, 10) >= today && (record.estado === 'programada' || record.estado === 'pendiente'))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

/** Consultas realizadas: citas completadas, de la más reciente a la más antigua. */
export function completedAppointments(records: ClinicalAppointment[]): ClinicalAppointment[] {
  return records.filter((record) => record.estado === 'completada').sort((a, b) => sortKey(b).localeCompare(sortKey(a)))
}

/** Registros con diagnóstico o tratamiento escrito (los vacíos no cuentan). */
export function clinicalNotes(records: ClinicalAppointment[], field: 'diagnostico' | 'tratamiento'): ClinicalAppointment[] {
  return records.filter((record) => Boolean(record[field]?.trim())).sort((a, b) => sortKey(b).localeCompare(sortKey(a)))
}

export type TimelineEvent = {
  id: string
  date: string | null
  time: string | null
  occurredAt?: string | null
  sequence?: number
  orderDocumented?: boolean
  kind: 'cita' | 'actividad' | 'evidencia' | 'historia' | 'odontograma' | 'diagnostico' | 'tratamiento'
  href?: string
  title: string
  detail: string | null
  status?: ClinicalAppointment['estado']
}

const evidenceLabels: Record<Evidence['tipo'], string> = { caso_clinico: 'Caso clínico', rx: 'Radiografía', documento: 'Documento' }

/**
 * Línea de tiempo con los registros existentes (citas médicas, actividades y evidencias), sin crear datos nuevos.
 * Una cita y la actividad que se generó al completarla se muestran como dos hechos distintos, tal como constan.
 */
export function buildTimeline(sources: { appointments?: ClinicalAppointment[]; activities?: Activity[]; evidence?: Evidence[]; history?: ClinicalHistory | null; odontogram?: Odontogram | null; patientPath?: string; patientCode?: string }): TimelineEvent[] {
  const { history, odontogram, patientPath } = sources
  const events: TimelineEvent[] = [
    ...(history ? [{ id: 'historia-' + history.id, date: clinicDateKey(history.updated_at ?? history.created_at ?? ''), time: null, kind: 'historia' as const, title: 'Historia clínica registrada', detail: null, href: patientPath + '/historial' }] : []),
    ...(odontogram?.revisiones?.length ? odontogram.revisiones.map((r): TimelineEvent => ({ id: 'odontograma-' + r.id, date: clinicDateKey(r.evaluada_en ?? ''), time: dentalTime(r.evaluada_en), occurredAt: r.evaluada_en, sequence: r.secuencia, orderDocumented: r.orden_documentado, kind: 'odontograma', title: r.origen === 'registro_anterior' ? 'Odontograma anterior conservado' : 'Evaluación dental confirmada', detail: r.profesional_nombre, href: patientPath + '/odontograma?revision=' + r.id })) : odontogram ? [{ id: 'odontograma-' + odontogram.id, date: clinicDateKey(odontogram.updated_at ?? ''), time: dentalTime(odontogram.updated_at), occurredAt: odontogram.updated_at, kind: 'odontograma' as const, title: 'Odontograma registrado', detail: odontogram.actualizado_por?.name ?? null, href: patientPath + '/odontograma' }] : []),
    ...(sources.appointments ?? []).map((record): TimelineEvent => ({
      id: `cita-${record.id}`, date: clinicDateKey(record.atendida_en ?? record.fecha ?? ''), time: record.atendida_en ? null : record.hora_inicio?.slice(0, 5) ?? null, kind: 'cita', href: appointmentLink(record),
      title: record.estado === 'completada' ? 'Consulta realizada' : record.estado === 'cancelada' ? (record.no_asistio ? 'No asistió' : 'Cita cancelada') : record.estado === 'pendiente' ? 'Solicitud de cita' : 'Cita programada',
      detail: record.diagnostico?.trim() ? `Diagnóstico: ${record.diagnostico.trim()}` : record.tratamiento?.trim() ? `Tratamiento: ${record.tratamiento.trim()}` : null,
      status: record.estado ?? null,
    })),
    ...(sources.appointments ?? []).flatMap((record) => (['diagnostico', 'tratamiento'] as const).flatMap((kind): TimelineEvent[] => {
      const detail = record[kind]?.trim()
      if (!detail) return []
      return [{
        id: kind + '-' + record.id, date: clinicDateKey(record.atendida_en ?? ''), time: null, kind,
        title: kind === 'diagnostico' ? 'Diagnóstico registrado' : 'Tratamiento registrado',
        detail, href: appointmentLink(record),
      }]
    })),
    ...(sources.activities ?? []).map((activity): TimelineEvent => ({ id: `actividad-${activity.id}`, date: activity.fecha.slice(0, 10), time: null, kind: 'actividad', title: activity.actividad, detail: null, href: sources.patientCode ? '/actividades?' + new URLSearchParams({ fecha: activity.fecha.slice(0, 10), paciente: sources.patientCode }) : undefined })),
    ...(sources.evidence ?? []).map((record): TimelineEvent => ({ id: `evidencia-${record.id}`, date: record.fecha.slice(0, 10), time: null, kind: 'evidencia', href: patientPath ? patientPath + '/radiografias' : undefined, title: `${evidenceLabels[record.tipo]} registrada`, detail: record.descripcion?.trim() || null })),
  ]
  return events.sort((a, b) => `${b.date ?? ''} ${b.time ?? ''}`.localeCompare(`${a.date ?? ''} ${a.time ?? ''}`) || ((a.occurredAt && b.occurredAt ? Date.parse(b.occurredAt) - Date.parse(a.occurredAt) : 0) || (b.sequence ?? 0) - (a.sequence ?? 0)))
}

export function evidenceCounts(records: Evidence[]): { tipo: Evidence['tipo']; label: string; count: number }[] {
  return (Object.keys(evidenceLabels) as Evidence['tipo'][]).map((tipo) => ({ tipo, label: evidenceLabels[tipo], count: records.filter((record) => record.tipo === tipo).length })).filter((item) => item.count)
}
