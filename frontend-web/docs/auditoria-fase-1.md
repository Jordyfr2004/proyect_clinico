# Fase 1 · Auditoría y estabilización funcional

Verificación realizada el 24 de diciembre de 2026, hora de Ecuador continental, en la rama `frontend-web`.

## Alcance y arquitectura

Se revisaron las rutas de React, sus guardas de rol, la navegación del expediente y los contratos de servicios que consumen la API Laravel. Se contrastaron las rutas y pruebas de la rama web con las de `origin/backend`. PostgreSQL sigue siendo la fuente de los registros y el disco de evidencias sigue detrás de la API. La aplicación móvil y los archivos de entorno quedan fuera de la entrega. Los datos de validación son ficticios y las migraciones se ejecutaron sobre PostgreSQL local desechable.

## Hallazgos y correcciones

| Requisito | Severidad | Defecto comprobado | Corrección |
| --- | --- | --- | --- |
| RF-01 | Alta | El alta aceptaba cédula y teléfono de ceros. La web también rechazaba fijos válidos. | Validación de cédula con dígito verificador, prefijo provincial o consular y tercer dígito. Soporte para documento extranjero alfanumérico, teléfonos fijos, celulares y prefijos internacionales. Normalización de entradas, control de fecha de nacimiento y detección de duplicados con el índice único existente. |
| RF-02 | Alta | La pieza editada se mostraba como registrada aun cuando el cambio estaba pendiente. | El estado de cada pieza se compara con la versión confirmada. El guardado tiene estado propio, impide dobles pulsaciones, conserva datos tras errores de red y utiliza la advertencia de salida del editor. El servidor comprueba la revisión dentro de la transacción para las escrituras de la web. |
| RF-03 | Media | El odontograma estaba dentro de Diagnósticos y el expediente no mostraba quién actualizó la ficha. | Acceso en el encabezado del expediente, fecha de actualización y profesional registrado en las nuevas escrituras. Se conserva el JSON clínico de otros formatos. Los odontogramas anteriores pueden mostrar su fecha existente y quedar sin atribución. |
| RF-04 | Alta | La línea de tiempo omitía historia clínica y odontograma. Además, pedía citas del mes actual y descartaba las de otros pacientes en el navegador. | Filtrado de citas por paciente desde la API y eventos diferenciados para historia, odontograma, citas, diagnósticos, tratamientos, actividades y evidencias. Se enlazan el expediente, las vistas filtradas y la cita concreta. Si falta una fecha verificable de diagnóstico o tratamiento se indica expresamente. Las fallas de consulta muestran una línea de tiempo parcial. |
| RF-05 | Alta | Las rutas de atención y completado podían cerrar una cita futura y trasladar su fecha programada al cobro. | Las dos rutas exigen confirmación explícita cuando el horario todavía no comienza. La atención y su actividad se guardan en una transacción con la fecha efectiva. El bloqueo de la cita y el estado final protegen frente a reintentos. Un ajuste posterior del horario conserva la fecha del cobro cuando consta la atención real. |
| RF-06 | Media | Las citas pasadas seguían presentándose como programadas. | Marca Vencida y filtro de citas programadas cuyo horario terminó y carecen de llegada registrada. Se conservan la gestión de llegada, reprogramación, cancelación e inasistencia y sus permisos. La etiqueta No asistió usa la marca del modelo de cancelación. |
| RF-07 | Alta | Diagnóstico abría el listado general. Agenda y Dashboard dependían de navegación transitoria. El listado paginado consultado por la web faltaba en la API de esta rama. | Enlaces a la cita mediante identificador en la URL y consulta autorizada por ID. Se recuperan el contexto y la vista al cargar el enlace. Los indicadores del Dashboard abren el día o mes que muestran. Se incorporó el listado paginado de `origin/backend` con sus pruebas y el filtro de vencidas. |
| RF-08 | Media | La carga y edición de un documento de evidencia podían registrarse como caso clínico. | Se usa la descripción del tipo en alta, edición y eliminación. El detalle de auditoría incluye la evidencia y el paciente. Una edición sin cambios evita una acción adicional. |
| RF-09 | Media | Cancelar un alta mantenía datos que podían reaparecer al volver a abrirla. | Cerrar y conservar es una acción explícita. El alta identifica el borrador recuperado y confirma su descarte. El borrador vive en el directorio durante esa sesión. Los formularios de citas advierten antes de descartar cambios. La edición clínica conserva el alcance del paciente y los mecanismos de confirmación existentes. |

La validación ecuatoriana se contrastó con la [documentación del INEC](https://anda.inec.gob.ec/anda/index.php/catalog/552/download/8237#page=20), la [información del Registro Civil sobre el prefijo 30](https://www.registrocivil.gob.ec/informativo/) y la [aclaración técnica de Gob.EC sobre cédulas consulares](https://gitlab.gobiernoelectronico.gob.ec/mintel/ge/rutr/gobec/-/issues/597).

## Auditoría complementaria

| Superficie revisada | Verificación y resultado |
| --- | --- |
| Inicio de sesión, recuperación, perfil y salida | Se revisaron guardas, renovación de la sesión almacenada y pruebas de acceso, recuperación y perfil. Ante un fallo temporal al restaurar la sesión, la aplicación conserva el token y permite reintentar al recargar. Un 401 confirmado sigue invalidándolo. Severidad media. |
| Dashboard, agenda, citas y actividades | Se verificaron filtros, vistas por rol, contadores, vínculos del expediente y paginación. El listado usa la ruta integrada en esta rama y los accesos rápidos conservan su período. |
| Pacientes, expediente, historia, odontograma, diagnósticos, tratamientos y evidencias | Se verificaron errores por campo, estados parciales, recarga, cambios pendientes, permisos de consulta y edición, y orden cronológico. Tras editar un paciente se usa la respuesta confirmada del PUT, lo que elimina un GET adicional que podía fallar después de guardar. Severidad media. |
| Caja y reportes | Se ejecutaron pruebas de cobro, filtros y cierres. La fecha efectiva de una atención se usa en el ingreso correspondiente. Se corrigió el desbordamiento de los filtros de cierres detectado a 375 px. Severidad media. |
| Servicios, usuarios, permisos, notificaciones y configuración | Se revisaron rutas, guardas, componentes y pruebas de los módulos. Los dos archivos locales preexistentes de paginación de notificaciones corresponden a otro cambio y no se publican en esta fase. |

Los cambios mantienen los componentes visuales existentes. La lista paginada limita la consulta de agenda, la historia pide solo las citas del paciente y el servidor conserva las restricciones de rol. Los mensajes de los formularios se exponen con sus campos, los avisos tienen estado accesible y las confirmaciones mantienen el foco.

## Pruebas ejecutadas

- Web. `npm test` registró 84 archivos y 775 pruebas aprobadas. Incluye la regresión de formato de paciente y ajustes a las pruebas de navegación y estados. `npm run build` y `npm run lint` terminaron con código 0.
- API. PHPUnit con PHP 8.4, GD y los controladores de PostgreSQL ejecutó 277 pruebas y 1655 aserciones sobre SQLite en memoria y PostgreSQL desechable. Incluye concurrencia de agenda y trazabilidad de esquemas. Se excluyó de la verificación final únicamente `NotificacionesClinicaTest.php`, archivo local preexistente sin seguimiento. En la ejecución que incluyó ese archivo fallaron seis casos de las rutas de su cambio pendiente. Las pruebas de notificaciones versionadas se ejecutaron.
- Chromium y PostgreSQL local. `node e2e/fase1.e2e.cjs` verificó un alta normalizada, el rechazo de ceros y duplicados, la historia, el odontograma desde el expediente, un fallo de conexión inducido en el PUT, el reintento, la nota y la atribución tras recargar, el enlace de cita tras recargar y volver, el adelanto confirmado y un único ingreso con fecha efectiva. Se comprobó la pantalla a 1366 y 390 px y se guardaron dos capturas fuera del repositorio.
- Pacientes. El E2E aprobó 43 de 43 comprobaciones de alta y edición, duplicados, filtros, borradores, recuperación de red, permisos y cierre de sesión.
- Caja y Reportes. El E2E aprobó 51 de 51 comprobaciones después de corregir el ancho de los filtros de cierres. Incluye conciliación con la API, CSV, impresión, reintentos, permisos y comprobaciones de axe y desbordamiento de 375 a 1920 px.
- Evidencias. La fase de almacenamiento disponible del E2E de API aprobó 24 de 24 comprobaciones de archivos y permisos. La copia usó disco local; la interrupción del disco se probó mediante el fallo simulado de escritura en PHPUnit.
- Administración. El E2E aprobó 50 de 50 comprobaciones de servicios, usuarios y auditoría. Incluye contraseñas de prueba, cuentas inactivas, permisos y comprobaciones de axe y desbordamiento de 375 a 1920 px.

## Riesgos, decisiones pendientes y despliegue

- Ejecutar las dos migraciones de trazabilidad antes de desplegar la API y publicar la web contra esa versión. Los nuevos campos son opcionales para los datos históricos. Ambas migraciones se aplicaron en una base de prueba sin tocar datos del consultorio.
- Acordar con la doctora si una atención adelantada requiere motivo estructurado, un paso de inicio persistido por separado o liberar la franja reservada original. La fase usa la confirmación de que la atención ocurrió y la hora real del cierre.
- Acordar un catálogo de tipos si deben admitirse documentos extranjeros exclusivamente numéricos. En esta fase, los documentos alfanuméricos se guardan en el identificador existente y un valor exclusivamente numérico sigue las reglas de cédula ecuatoriana. La validación de formato no demuestra la identidad de una persona.
- Acordar si el expediente debe guardar revisiones históricas completas del odontograma. La vista presenta el estado actual, su última fecha y el autor de las nuevas escrituras. Tampoco hay una fecha clínica independiente para cada anotación retrospectiva de diagnóstico y tratamiento.
- Revisar la idempotencia de reenvíos de archivos si se requiere prevenir duplicados al perderse la respuesta de una carga exitosa. El formulario bloquea un segundo envío simultáneo y la auditoría corresponde a cada registro creado.
- La prueba de navegador se realizó en Chromium y con un disco de evidencias local en la copia de pruebas. Quedan pendientes la validación física del FTP del consultorio, la entrega de correos en una cuenta de prueba externa y la revisión clínica en el entorno de despliegue. Las pruebas de recuperación y almacenamiento simulado cubren los contratos y errores esperados.

## Cambios y publicación

- API y migraciones. [`dfd63cff451b2d179931b71733d98d4d13a07afe`](https://github.com/Jordyfr2004/proyect_clinico/commit/dfd63cff451b2d179931b71733d98d4d13a07afe)
- Web y regresiones. [`e2bf47fcaabe303f91fd9a414683143a99f9a6d1`](https://github.com/Jordyfr2004/proyect_clinico/commit/e2bf47fcaabe303f91fd9a414683143a99f9a6d1)

- Ajuste adaptable de Caja. [`ce5f6adb599c73c936fb448e3436ee124bdca64e`](https://github.com/Jordyfr2004/proyect_clinico/commit/ce5f6adb599c73c936fb448e3436ee124bdca64e)

- Actualización de las comprobaciones E2E de Administración. [`31fd84d8d62bf8990e4c8dca318c2a8016f6159b`](https://github.com/Jordyfr2004/proyect_clinico/commit/31fd84d8d62bf8990e4c8dca318c2a8016f6159b)
- Convención de almacenamiento de la hora de atención. [`a75773e7d1d5313e9d32089e997cd26e4388b92e`](https://github.com/Jordyfr2004/proyect_clinico/commit/a75773e7d1d5313e9d32089e997cd26e4388b92e)
- Historial de la rama con el informe publicado. [Commits de `frontend-web`](https://github.com/Jordyfr2004/proyect_clinico/commits/frontend-web/)

El inventario exacto de archivos está en las vistas de cada commit. Incluye solicitudes y servicios de Pacientes, Agenda, Actividades, Odontograma y Evidencias, el contrato de rutas, las dos migraciones, las vistas de expediente, Dashboard, agenda y autenticación, y sus pruebas.
