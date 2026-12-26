# Fase 1.1 · Integración y validación funcional

## Resumen ejecutivo

La API de la Fase 1 se incorporó a backend y se conciliaron los cambios exclusivos de esa rama en frontend-web. Ambas contienen el mismo árbol backend-api. El Dashboard abre solicitudes mediante ?tab=solicitudes y la pestaña responde a recarga, retroceso y avance. Las notificaciones conservan la solicitud en la URL y mantienen compatibilidad con enlaces anteriores.

Los dos archivos locales de notificaciones se integraron después de completar sus dependencias. Se ejecutó toda la suite de API. La comprobación adicional del móvil identificó pendientes preexistentes que impiden declarar su aceptación funcional completa. La validación de servicios externos del consultorio continúa pendiente.

## Estado inicial y estrategia

Referencia inicial de web, 7f05dec5b9065d12d784bdb02d214004c5839414. Referencia de backend, 15418a9. Tras git fetch origin, git rev-list --left-right --count origin/frontend-web...origin/backend devolvió 17 y 7.

Los 17 commits exclusivos de web eran 7f05dec, a75773e, 31fd84d, ce5f6ad, e2bf47f, dfd63cf, 5c2da31, bcfbceb, 0e2abcd, de9980a, 9433f62, 9889ad3, 37b984c, 3f506fd, 93c9474, 0ed3c34 y a640014. Los siete de backend eran 15418a9, ec82443, 6870504, 9825477, 4ad71c9, 44e217e y 027cbd0.

Se usó un worktree separado de backend y se seleccionaron dfd63cf y a75773e por sus cambios de API y migraciones. Se conservaron el buscador de pacientes y reservas de 9825477, la normalización de DatosPersona y la retirada del endpoint de auditoría decidida en 15418a9. Se trasladó la API conciliada a web por archivos del directorio backend-api. La comparación final se hace con git diff backend frontend-web -- backend-api.

Los conflictos afectaron AgendaController, AgendaService, solicitudes de Paciente, rutas y pruebas paginadas. Se conservó una sola implementación del listado, agregando vencidas y atención real. La eliminación previa de ReglasDatos se resolvió conservando sus validaciones y el bloqueo por intentos fallidos de la Fase 1, junto con DatosPersona para normalizar nombres. Los fixtures se ajustaron donde la Fase 1 había cambiado deliberadamente formatos y mensajes. Los commits de presentación y aplicación móvil conservaron su propósito original.

## Matriz de cumplimiento

| Requisito | Implementado y probado |
| --- | --- |
| RF-1.1-01 | API equivalente en backend y frontend-web, con migraciones, buscadores separados y reglas de revisión, atención y auditoría. Compatibilidad de campos anteriores conservada. La aceptación integral del móvil tiene pendientes independientes. |
| RF-1.1-02 | Dashboard enlaza /citas-medicas?tab=solicitudes. La pestaña deriva de la URL. Se probaron recarga, retroceso, avance y enlaces de notificaciones. El identificador de cita mantiene prioridad cuando corresponde. |
| RF-1.1-03 | Paginación estable, filtro de no leídas, validación de parámetros y marcado masivo. Las seis pruebas locales se integraron y ejecutaron. Se conservan data, no_leidas y marcado individual. |
| RF-1.1-04 | PostgreSQL nuevo y existente, migraciones pendientes, JSON histórico, autor opcional, FK y fecha de Ecuador probados. Los campos agregados son anulables. |
| RF-1.1-05 | API y E2E de pacientes, odontograma, autor, revisiones obsoletas, historial, consultas por paciente y cita, atención anticipada y cobro único. Los conflictos devuelven 409 sin alterar el odontograma ni duplicar auditoría. |
| RF-1.1-06 | Contratos de correo y errores de almacenamiento probados. PNG y PDF ficticios cargados y descargados mediante disco local desechable. FTP y correo externos pendientes. |

## Notificaciones y defectos adicionales

Las seis pruebas fallaban porque el controlador entregaba hasta 50 registros sin metadatos de página, ignoraba page, per_page y estado y carecía de PUT /notificaciones/leidas. El trait local ya contenía la paginación y sus mensajes pero no estaba conectado. Se integró, se agregó la ruta bajo la guarda de doctora y asistente y se conservó el marcado individual. La paginación desempata por ID cuando coinciden las fechas. El contador de no leídas sigue siendo global para la clínica.

Los archivos locales se integraron dentro del alcance autorizado para esta fase y conservan sus pruebas. Ninguna prueba fue desactivada o eliminada.

Se concilió la normalización de nombres para conservar el formato de backend y el enviado por web. Se conservaron el bloqueo por contraseñas fallidas y los límites por minuto. Se resolvió un aviso de React Compiler en el callback que cierra el detalle de cita.

## Resultados reales

Entorno Windows, PHP 8.4 con GD, pdo_pgsql y pgsql, Node, Chromium y PostgreSQL local desechable en 127.0.0.1:55432. Frontend de prueba en http://127.0.0.1:5181 y API en http://127.0.0.1:8011/api. Browser plugin no disponible. Se usó Playwright instalado. El flujo específico fue Dashboard, Ver citas médicas, solicitudes, recarga, cambio de pestaña, atrás y adelante.

| Comando ejecutado | Resultado |
| --- | --- |
| npm test en frontend-web | 84 archivos, 777 pruebas aprobadas, 0 fallidas, 0 omitidas. |
| npm run build | TypeScript y Vite completados con código 0. |
| npm run lint | Código 0 y sin avisos tras corregir el callback. |
| php -d extension=gd -d extension=pdo_pgsql -d extension=pgsql vendor/bin/phpunit en backend | 307 pruebas y 1812 aserciones aprobadas, 0 fallidas y 0 omitidas, en la ejecución final. |
| Mismo comando en la copia de API de web | 307 pruebas y 1807 aserciones aprobadas antes de ampliar la prueba de migraciones. Los árboles finales de API coinciden. |
| node e2e/fase11.e2e.cjs | Dashboard, URL, recarga, atrás, adelante, solicitud inexistente y ancho de 390 px aprobados. Sin errores de JavaScript. Captura fuera del repositorio. |
| node e2e/fase1.e2e.cjs | Validación, duplicados, historia, odontograma, fallo de PUT, reintento, persistencia, autor, enlace de cita y adelanto con cobro único aprobados. |
| node e2e/etapa72-evidencias.api.cjs salida.json todo | 23 de 23 comprobaciones aprobadas. PNG, PDF, permisos, igualdad de bytes descargados, archivos inválidos, edición y eliminación sobre almacenamiento desechable. |
| npm test en frontend móvil | 19 suites, 112 pruebas aprobadas, 4 fallidas, 0 omitidas. Pendiente independiente descrito abajo. |

La suite completa incluye PasswordRecoveryTest, AuthRateLimitTest, EvidenciasArchivosTest, AgendaConcurrenciaTest, EsquemasTrazabilidadTest, Fase11MigracionesTest y Fase11OdontogramaTest. Se configuraron AGENDA_TEST_PGSQL_URL y CLINICA_TEST_PGSQL_URL hacia una base local cuyo nombre termina en _test. Las pruebas de concurrencia usan conexiones PostgreSQL independientes. No se usaron filtros de exclusión. Las primeras ejecuciones detectaron conflictos de integración y un fixture de zona horaria, corregidos antes de los resultados finales.

## Migraciones y aplicación segura

Las migraciones 2026_12_24_000001_add_odontogram_author.php y 2026_12_24_000002_add_attended_at_to_agenda.php están en ambas ramas. Agregan revisión y autor anulables al odontograma y hora efectiva anulable a Agenda. La FK usa SET NULL y conserva el odontograma al eliminar su autor. La fecha usa timestamp without time zone, con la convención existente de recepción. El consultorio debe configurar APP_TIMEZONE=America/Guayaquil.

La prueba de base existente retira esas columnas en la base ficticia, crea registros antiguos, marca las migraciones como pendientes y ejecuta Artisan. Comprueba su aplicación, conservación del JSON y fechas, nuevos campos nulos, atención a las 23:45 de Ecuador y conservación del odontograma al eliminar un autor ficticio. La creación completa de esquemas también se prueba desde una base vacía.

Para desplegar, el operador debe disponer de autorización y respaldo PostgreSQL comprobado, detener temporalmente las escrituras, ejecutar php artisan migrate:status, aplicar php artisan migrate --force y verificar el estado antes de habilitar API y web. Debe comprobar después un expediente histórico y datos ficticios autorizados. Ante un fallo debe conservar mantenimiento y revisar el error y las migraciones aplicadas antes de reintentar. Un rollback de columnas requiere evaluar los nuevos datos que se perderían. El respaldo y el procedimiento operativo determinan la recuperación de producción.

No se aplicaron migraciones a la base real. Una API nueva requiere esas migraciones antes de habilitar escrituras.

## Compatibilidad móvil y riesgos pendientes

El directorio frontend permanece idéntico al commit 7f05dec. Los parsers móviles admiten campos adicionales y los contratos anteriores de consulta y marcado individual se conservan. La ejecución adicional de sus pruebas identificó cuatro fallos preexistentes en appointments.test.tsx. Esperan Alert y el texto Cita del AAAA-MM-DD, mientras la pantalla existente usa Modal y fechas formateadas.

La ruta /agenda/mis-citas/{id}/reprogramar que consume el móvil tampoco existe en ninguna de las dos ramas revisadas. Estos problemas requieren trabajo móvil específico y bloquean declarar su aceptación funcional completa. No se modificaron sus pruebas para ocultar los fallos.

Los documentos extranjeros exclusivamente numéricos, las revisiones históricas completas del odontograma y el motivo obligatorio de adelanto siguen siendo decisiones de negocio de la Fase 1.

## Servicios externos

PasswordRecoveryTest verifica el contrato de correo, rechazos del proveedor, fallos de red, códigos vencidos, reenvío y revocación. El proveedor se simula. EvidenciasArchivosTest prueba fallos de escritura y conservación consistente de registros. El E2E usa carga y descarga reales contra un disco local de la copia desechable. El correo de esa copia está neutralizado.

No había un entorno externo de FTP o correo autorizado para entregar mensajes o archivos. Su validación física queda pendiente con cuentas y archivos de prueba. No se alteraron credenciales existentes.

## Archivos y publicación

Los archivos incluidos son los siguientes.

- backend-api/app/Http/Controllers/Api/Configuracion/AuditoriaController.php
- backend-api/app/Http/Controllers/Api/Notificacion/NotificacionClinicaController.php
- backend-api/app/Http/Controllers/Api/Notificacion/PaginaNotificaciones.php
- backend-api/app/Http/Controllers/Api/Paciente/PacienteController.php
- backend-api/app/Http/Controllers/Api/Usuario/UsuarioController.php
- backend-api/app/Http/Requests/Auth/RegisterPacienteRequest.php
- backend-api/app/Http/Requests/Paciente/DatosPacienteRequest.php
- backend-api/app/Http/Requests/Paciente/StorePacienteRequest.php
- backend-api/app/Http/Requests/Paciente/UpdatePacienteRequest.php
- backend-api/app/Services/AuditoriaService.php
- backend-api/app/Services/PacienteService.php
- backend-api/app/Support/DatosPersona.php
- backend-api/routes/api.php
- backend-api/tests/Feature/BusquedaPacientesAgendaTest.php
- backend-api/tests/Feature/EsquemasTrazabilidadTest.php
- backend-api/tests/Feature/Fase11MigracionesTest.php
- backend-api/tests/Feature/Fase11OdontogramaTest.php
- backend-api/tests/Feature/NotificacionesClinicaTest.php
- backend-api/tests/Feature/UpdatePacienteTest.php
- backend-api/tests/Feature/ValidacionDatosPersonaTest.php
- frontend-web/e2e/fase11.e2e.cjs
- frontend-web/src/features/dashboard/DashboardPage.test.tsx
- frontend-web/src/features/dashboard/DashboardPage.tsx
- frontend-web/src/features/medical-appointments/MedicalAppointmentsPage.test.tsx
- frontend-web/src/features/medical-appointments/MedicalAppointmentsPage.tsx
- frontend-web/src/features/notifications/NotificationBell.tsx
- frontend-web/src/features/notifications/notificationService.ts
- frontend-web/src/features/notifications/stage71Notifications.test.tsx
- frontend-web/docs/auditoria-fase-1.1.md

Commits de backend, publicados en su rama.

- [5b5ce918](https://github.com/Jordyfr2004/proyect_clinico/commit/5b5ce9186a22d4b2f022a3463f1a903e5ad9b6ed) · Fase 1: validar pacientes y preservar la trazabilidad de la atenciÃ³n
- [61f8ab7a](https://github.com/Jordyfr2004/proyect_clinico/commit/61f8ab7a14f31421a89470f5e20220757cf05589) · Fase 1: guardar la hora de atenciÃ³n con la convenciÃ³n de recepciÃ³n
- [1e784ef9](https://github.com/Jordyfr2004/proyect_clinico/commit/1e784ef9c7115b46dfb8248f8346d360cfcf4da9) · Fase 1.1: integrar notificaciones y verificar contratos y migraciones
- [532f992b](https://github.com/Jordyfr2004/proyect_clinico/commit/532f992b6743608ebc3c90b64412acfcdf0fbd04) · Fase 1.1: verificar migraciones pendientes, autor y fecha histÃ³rica
- [b60d5d4a](https://github.com/Jordyfr2004/proyect_clinico/commit/b60d5d4ac5a4afdb6d8ac65fbab3ae6af12b1e83) · Fase 1.1: fijar la zona horaria del dato de prueba de atenciÃ³n

Commits de frontend-web, publicados en su rama.

- [13b39683](https://github.com/Jordyfr2004/proyect_clinico/commit/13b39683fe4cb03d0fb7ed1ea178fac83d9a3251) · Fase 1.1: sincronizar la API con la rama backend integrada
- [cc112eae](https://github.com/Jordyfr2004/proyect_clinico/commit/cc112eaeadec4862a0dc7f68038a77b688454b19) · Fase 1.1: conservar solicitudes pendientes en la URL y el historial
- [928b2db8](https://github.com/Jordyfr2004/proyect_clinico/commit/928b2db8fa8f93c4cf017e1cae37c9acb32ee833) · Fase 1.1: ampliar la regresiÃ³n de migraciones y resolver aviso de compilador
- [ee60b8a5](https://github.com/Jordyfr2004/proyect_clinico/commit/ee60b8a5c63903b02950ad488791252e161f15f3) · Fase 1.1: fijar la zona horaria del dato de prueba de atenciÃ³n

El commit del propio informe se consulta en el [historial del documento](https://github.com/Jordyfr2004/proyect_clinico/commits/frontend-web/frontend-web/docs/auditoria-fase-1.1.md).

La divergencia histórica entre ramas puede persistir porque los commits de presentación y merges previos tienen propósitos distintos. La igualdad del árbol backend-api verifica la integración funcional. La aceptación definitiva corresponde a la auditoría independiente, con los límites de móvil y servicios externos expresamente documentados.


## Ajuste final de notificaciones web

La auditoría posterior comprobó que la campana descartaba los metadatos de página, mostraba únicamente la primera página y conservaba una referencia a 50 registros. Los filtros y el marcado masivo de la API tampoco estaban conectados a sus controles.

Se implementó el consumo estricto de current_page, last_page, per_page y total, junto con no_leidas. Cargar más amplía el conjunto consultado. Las actualizaciones manuales, de foco y del sondeo vuelven a consultar las páginas abiertas desde la primera, combinan por ID y mantienen el orden cronológico. El conjunto anterior se conserva si falla una consulta adicional. Los filtros Todas y Sin leer envían estado=todas o estado=no_leidas y reinician la paginación al cambiar.

Marcar todas como leídas consume PUT /notificaciones/leidas con confirmación que explica el efecto compartido para doctora y asistente. El bloqueo síncrono impide dobles envíos y se conserva el marcado individual. La interfaz consulta otra vez el contador global y el listado después de confirmar la escritura. Las respuestas inválidas y los errores muestran un aviso. El enlace a la solicitud conserva el identificador en la URL.

Se distinguieron carga inicial, carga adicional, actualización, lista vacía, filtro sin resultados, error de consulta, error de escritura y confirmación de lectura. Se retiraron los mensajes de cantidades fijas. La lista desplazable admite foco de teclado y los botones usan colores del sistema con contraste comprobado. La confirmación compartida mantiene abierta la campana durante la interacción con el diálogo.

Los archivos modificados fueron notificationService.ts, NotificationBell.tsx, notifications.css y stage71Notifications.test.tsx, dentro de frontend-web/src/features/notifications, y el E2E frontend-web/e2e/notificaciones-fase11.e2e.cjs. Esta sección actualiza el informe requerido. Se atendieron RF-01 a RF-05 del ajuste usando los endpoints existentes.

### Verificación del ajuste

| Comando | Resultado real |
| --- | --- |
| npm test | 84 archivos y 784 pruebas aprobadas, 0 fallidas y 0 omitidas. Incluye siete casos nuevos de páginas, filtros, confirmación, dobles envíos, errores, respuesta inválida y sondeo con varias páginas cargadas. |
| npm run build | TypeScript y Vite completados con código 0. |
| npm run lint | Código 0, sin avisos en la ejecución final. |
| node e2e/notificaciones-fase11.e2e.cjs | Aprobado contra la API local y PostgreSQL desechable. Se recorrieron todas las páginas de más de 20 notificaciones ficticias, se comprobó la ausencia de duplicados, filtro sin leer, marcado individual y masivo, contador global y visibilidad compartida con asistente. |
| Axe y adaptación en Chromium | Sin violaciones de las reglas ejecutadas y sin desbordamiento a 390, 768 y 1366 px. Se guardaron capturas fuera del repositorio. |

El flujo E2E utilizó exclusivamente el entorno desechable identificado por el marcador de las pruebas, con web en 127.0.0.1:5181 y API en 127.0.0.1:8011. Las pruebas unitarias conservaron los casos de navegación contextual, sesión, errores HTTP, falta de conexión y actualización automática.

La prueba de navegador detectó y permitió corregir foco ausente en la lista desplazable, contraste de botones y cierre de la campana al interactuar con la confirmación situada en un portal. Se volvieron a ejecutar las pruebas después de corregirlos.

El ajuste se limita al frontend web. La API y la aplicación móvil conservan sus versiones publicadas en la entrega anterior. La verificación visual de este ajuste se realizó en Chromium. Los pendientes de servicios externos y móvil documentados antes siguen fuera de su alcance.

Commit de implementación publicado en frontend-web, [76dfa01c7e110ecb222f8d9caed56076334ba4f6](https://github.com/Jordyfr2004/proyect_clinico/commit/76dfa01c7e110ecb222f8d9caed56076334ba4f6).
