import { clinicDateKey, formatDate } from '../../utils/displayFormat'

const time = new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
export function dentalTime(value: string | null | undefined): string | null {
  if (!value || !/[T ]\d{2}:\d{2}/.test(value)) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : time.format(date)
}
export function dentalDateLabel(value: string | null | undefined): string {
  if (!value) return 'Fecha no registrada'
  const date = clinicDateKey(value)
  if (!date) return 'Fecha no registrada'
  return formatDate(date) + ' · ' + (dentalTime(value) ?? 'Hora no registrada')
}
