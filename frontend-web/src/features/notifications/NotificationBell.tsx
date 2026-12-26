import { Bell, CalendarClock, Check, RefreshCw } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { invalidateClinicalQueries, removeClinicalQueries, useClinicalQuery } from '../../services/clinicalQuery'
import { getNotificationPages, markAllNotificationsRead, type NotificationFilter, markNotificationRead, notificationTime, NOTIFICATIONS_POLL_MS, type ClinicNotification } from './notificationService'
import { useConfirmDialog } from '../../components/ui/useConfirmDialog'
import './notifications.css'

const errorText = (error: unknown) => isAxiosError(error) && !error.response ? 'Sin conexión con el servidor.' : 'No fue posible consultar las notificaciones.'

export function NotificationBell() {
  const navigate = useNavigate()
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [filter, setFilter] = useState<NotificationFilter>('todas')
  const [success, setSuccess] = useState<string | null>(null)
  const requestedPages = useRef<Record<NotificationFilter, number>>({ todas: 1, no_leidas: 1 })
  const mutationPending = useRef(false)
  const loadingMore = useRef(false)
  const [fetchingMore, setFetchingMore] = useState(false)
  const { confirm, dialog } = useConfirmDialog()
  const root = useRef<HTMLDivElement | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const query = useClinicalQuery(['notifications', filter], (signal) => getNotificationPages(filter, requestedPages.current[filter], signal), { refetchInterval: NOTIFICATIONS_POLL_MS, refetchOnWindowFocus: true, staleTime: 15_000 })
  const unread = query.data?.no_leidas ?? 0
  const badge = unread > 99 ? '99+' : String(unread)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => { if (!mutationPending.current && !root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  const close = () => { setOpen(false); trigger.current?.focus() }
  const markRead = async (notification: ClinicNotification): Promise<boolean> => {
    if (notification.leida_en) return true
    if (mutationPending.current) return false
    mutationPending.current = true
    setSuccess(null)
    setBusyId(notification.id); setActionError(null)
    try {
      await markNotificationRead(notification.id)
      setSuccess('Notificación marcada como leída.')
      await invalidateClinicalQueries(['notifications'])
      return true
    } catch (error) {
      setActionError(isAxiosError(error) && error.response?.status === 404 ? 'La notificación ya no existe (por ejemplo, el paciente canceló la solicitud).' : 'No fue posible marcarla como leída. Inténtalo de nuevo.')
      if (isAxiosError(error) && error.response?.status === 404) void invalidateClinicalQueries(['notifications'])
      return false
    } finally { mutationPending.current = false; setBusyId(null) }
  }
  const markAll = async () => {
    if (mutationPending.current) return
    mutationPending.current = true
    try {
      if (!(await confirm({ title: '¿Marcar todas como leídas?', message: 'Se marcarán todas las notificaciones sin leer de la clínica, incluidas las de otras páginas. Este cambio será visible para la doctora y la asistente.', confirmLabel: 'Marcar todas', cancelLabel: 'Cancelar', tone: 'primary' }))) return
      setBusyId('all'); setActionError(null); setSuccess(null)
      const response = await markAllNotificationsRead()
      setSuccess(response.message)
      await invalidateClinicalQueries(['notifications'])
    } catch {
      setActionError('No fue posible marcar todas como leídas. Consulta nuevamente antes de reintentar.')
    } finally { mutationPending.current = false; setBusyId(null) }
  }
  const loadMore = async () => {
    if (!query.data || query.isFetching || loadingMore.current || mutationPending.current) return
    loadingMore.current = true
    setFetchingMore(true)
    const previous = requestedPages.current[filter]
    requestedPages.current[filter] = query.data.current_page + 1
    try {
      const result = await query.refetch()
      if (result.isError) requestedPages.current[filter] = previous
    } finally { loadingMore.current = false; setFetchingMore(false) }
  }
  const changeFilter = (next: NotificationFilter) => {
    if (next === filter) return
    removeClinicalQueries(['notifications', next])
    requestedPages.current[next] = 1
    setFilter(next); setActionError(null); setSuccess(null)
  }
  const openRequest = async (notification: ClinicNotification) => {
    if (!notification.cita_id || mutationPending.current) return
    await markRead(notification)
    setOpen(false)
    navigate('/citas-medicas?' + new URLSearchParams({ tab: 'solicitudes', solicitud: notification.cita_id! }), { state: { solicitud: notification.cita_id } })
  }

  const list = query.data?.data ?? []
  const label = query.data ? `Notificaciones, ${unread === 0 ? 'ninguna sin leer' : `${unread} sin leer`}` : 'Notificaciones'
  return <div className="notification-root" onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); close() } }} ref={root}>
    <button aria-controls={open ? panelId : undefined} aria-expanded={open} aria-label={label} className="notification-trigger" data-unread={unread > 0} onClick={() => { setActionError(null); setOpen((value) => !value) }} ref={trigger} type="button">
      <Bell aria-hidden="true" size={19}/>
      {unread > 0 ? <span aria-hidden="true" className="notification-badge">{badge}</span> : null}
    </button>
    {open ? <section aria-label="Notificaciones clínicas" className="notification-panel" id={panelId} role="dialog">
      <header className="notification-head">
        <div className="min-w-0"><h2 className="notification-title">Notificaciones</h2><p className="notification-subtitle">{query.data ? `${unread === 0 ? 'Todo leído' : `${unread} sin leer`} · compartidas por el equipo clínico` : 'Solicitudes de cita de los pacientes'}</p></div>
        <button aria-label="Actualizar notificaciones" className="notification-icon-button" disabled={query.isFetching} onClick={() => { void query.refetch() }} type="button"><RefreshCw aria-hidden="true" className={query.isFetching ? 'notification-spin' : undefined} size={16}/></button>
      </header>
      <div className="notification-toolbar">
        <div aria-label="Filtrar notificaciones" className="notification-actions" role="group">
          <button aria-pressed={filter === 'todas'} className="notification-action" disabled={Boolean(busyId) || query.isFetching} onClick={() => changeFilter('todas')} type="button">Todas</button>
          <button aria-pressed={filter === 'no_leidas'} className="notification-action" disabled={Boolean(busyId) || query.isFetching} onClick={() => changeFilter('no_leidas')} type="button">Sin leer</button>
        </div>
        <button className="notification-action" disabled={!query.data || unread === 0 || Boolean(busyId) || query.isFetching} onClick={() => { void markAll() }} type="button">{busyId === 'all' ? 'Marcando todas…' : 'Marcar todas como leídas'}</button>
      </div>
      {success ? <p className="notification-foot" role="status">{success}</p> : null}
      {actionError ? <p className="notification-alert" role="alert">{actionError}</p> : null}
      {query.isError && !query.data ? <div className="notification-state" role="alert"><p>{errorText(query.error)}</p><button className="notification-retry" onClick={() => { void query.refetch() }} type="button">Reintentar</button></div>
        : !query.data ? <p className="notification-state" role="status"><span aria-hidden="true" className="admin-spinner"/>Consultando notificaciones…</p>
          : list.length === 0 ? <div className="notification-state notification-empty"><Bell aria-hidden="true" size={22}/><p>{filter === 'no_leidas' ? 'No hay notificaciones sin leer.' : 'No hay notificaciones.'}</p></div>
            : <ul aria-label="Notificaciones recientes" className="notification-list" tabIndex={0}>{list.map((notification) => {
              const time = notificationTime(notification.created_at)
              const isUnread = !notification.leida_en
              return <li className="notification-item" data-unread={isUnread} key={notification.id}>
                <span aria-hidden="true" className="notification-dot"/>
                <div className="min-w-0 flex-1">
                  <p className="notification-item-title">{notification.titulo}{isUnread ? <span className="sr-only"> (sin leer)</span> : null}</p>
                  <p className="notification-item-text">{notification.mensaje}</p>
                  <p className="notification-meta"><time dateTime={notification.created_at} title={time.full}>{time.label}</time></p>
                  <div className="notification-actions">
                    {notification.cita_id ? <button className="notification-action notification-action-primary" disabled={Boolean(busyId) || query.isFetching} onClick={() => { void openRequest(notification) }} type="button"><CalendarClock aria-hidden="true" size={14}/>Abrir solicitud</button> : null}
                    {isUnread ? <button className="notification-action" disabled={Boolean(busyId) || query.isFetching} onClick={() => { void markRead(notification) }} type="button"><Check aria-hidden="true" size={14}/>{busyId === notification.id ? 'Marcando…' : 'Marcar como leída'}</button> : null}
                  </div>
                </div>
              </li>
            })}</ul>}
      {query.data && query.data.current_page < query.data.last_page ? <div className="notification-foot"><button className="notification-retry" disabled={query.isFetching || Boolean(busyId)} onClick={() => { void loadMore() }} type="button">{query.isFetching && fetchingMore ? 'Cargando más…' : 'Cargar más'}</button></div> : null}
      {query.data && query.isFetching ? <p className="notification-foot" role="status">{fetchingMore ? 'Cargando registros adicionales…' : 'Actualizando notificaciones…'}</p> : null}
      {query.data && query.isError ? <p className="notification-foot" role="alert">No se pudo actualizar; se muestra la última consulta.</p> : null}
    </section> : null}
    {dialog}
  </div>
}
