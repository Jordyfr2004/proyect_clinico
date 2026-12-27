# Fase 2.1 — Odontograma e historial dental

Estado de esta actualización: **Fase 2.1 abierta, correcciones preparadas para nueva auditoría independiente.** La aceptación operativa y clínica permanece pendiente.

Fecha: 26 de diciembre de 2026. Repositorio: [proyect_clinico](https://github.com/Jordyfr2004/proyect_clinico).
Bases revisadas: frontend-web 64aeb42050fef9845b8fc3701c713ff6b37a5d42 y backend b60d5d4ac5a4afdb6d8ac65fbab3ae6af12b1e83.

## Resumen ejecutivo

Se implementó un espacio de evaluación dental dentro del expediente, con dentición permanente, temporal y mixta; piezas y superficies seleccionables; hallazgos múltiples; observaciones; confirmación explícita; revisiones completas persistidas; evolución por pieza; comparación y consulta/impresión histórica. Se conservaron la identidad visual, los datos del odontograma anterior y los contratos generales de las fases 1 y 1.1.

La persistencia usa Laravel y PostgreSQL. La revisión anterior, el estado actual, el nuevo snapshot y la auditoría se procesan dentro de la misma transacción. La API verifica permisos, anatomía de superficies, revisión base e idempotencia. Los borradores son temporales en memoria del editor: nunca se presentan como evaluaciones confirmadas.

El alcance técnico está implementado y probado. La aprobación del catálogo, la simbología y las restricciones clínicas corresponde a la doctora antes de su uso asistencial. Publicar el código no aplica la migración ni despliega el sistema en producción.

## Análisis inicial y arquitectura

No se encontraron AGENTS.md aplicables en el directorio del proyecto y sus ancestros revisados. Se inspeccionaron las rutas del expediente, OdontogramPreview, odontogramService, odontogramDisplay, patientSummary, impresión, modelo Odontograma, controlador, servicio, migraciones, auditoría, permisos y pruebas de las fases previas.

Antes: una fila por paciente en odontogramas, con datos JSON, revision UUID y actualizado_por_id. El namespace frontend_web_v1 describe una condición y una observación por pieza permanente. Los datos de otros clientes pueden ocupar otros namespaces. La aplicación ya utiliza bloqueo del paciente, control de revisión y auditoría transaccional; no existía una colección completa de evaluaciones.

Ahora:

1. DentalWorkspace carga el odontograma actual del paciente mediante el contrato existente.
2. La doctora inicia una evaluación y modifica una copia en memoria.
3. El panel muestra cambios, observaciones y una cita opcional del mismo paciente.
4. La confirmación envía datos, revision_base, solicitud_id y cita_id.
5. OdontogramaService bloquea al paciente, verifica concurrencia, preserva el registro previo si corresponde, actualiza el estado actual e inserta una revisión completa junto con la auditoría.
6. El historial se consulta por páginas; los snapshots completos se recuperan individualmente al abrirlos o compararlos.

No se agregaron planes de tratamiento, presupuestos ni diagnósticos automáticos. Las categorías hallazgo, tratamiento existente y tratamiento propuesto describen lo registrado por la profesional.

## Interfaz y flujo implementado

- Ruta /pacientes/:id/odontograma, integrada en el expediente y accesible desde el resumen. Los accesos anteriores redirigen a esta única interfaz clínica.
- Morfologías SVG diferenciadas de incisivos, caninos, premolares y molares; cuadrantes organizados desde la perspectiva del paciente.
- Dentición permanente de 32 posiciones, temporal de 20 y mixta mostrando las 52 posiciones posibles. Cambiar la configuración no borra piezas ocultas y no se impone una dentición por edad.
- Identificadores FDI y nombres de piezas, incluida la dentición temporal. Selección mediante ratón o flechas del teclado.
- Esquema de cinco superficies seleccionables con teclado, más selección de pieza completa. Mesial, distal, vestibular, palatina/lingual e incisal/oclusal dependen de la pieza.
- Catálogo inicial: sano, caries, restauración, ausente, fractura, sellante, corona, prótesis, implante, endodoncia, extracción registrada y pendiente. La ausencia de hallazgos indica sin evaluación.
- Múltiples hallazgos independientes por pieza/superficie, con categoría y UUID estable. Observación por pieza y general. La leyenda usa texto y abreviaturas, además de marcas visuales.
- Retirar un hallazgo modifica únicamente el borrador. La evaluación anterior permanece consultable.
- Estados de consulta, evaluación sin cambios, borrador pendiente, guardado, confirmación, fallo de conexión y conflicto.
- Confirmación antes de guardar y advertencia al abandonar cambios. Un bloqueo síncrono impide envíos simultáneos desde el editor; reintentar el mismo borrador reutiliza solicitud_id.
- Historial completo paginado y filtrado por cambios de una pieza. Selección de dos revisiones, fechas/autores, hallazgos agregados, retirados o modificados y observaciones antes/después.
- Enlaces de la línea de tiempo a cada revisión específica dentro de las 20 evaluaciones recientes incluidas en el resumen; el historial paginado conserva el acceso a todas las anteriores.
- Impresión del estado actual o de una revisión histórica: paciente, fecha y autor disponibles, dibujo, leyenda, observación general y detalle completo de piezas. Los controles quedan ocultos.

La convención FDI se contrastó con [ISO 3950:2016, vista de la norma](https://cdn.standards.iteh.ai/samples/68292/f72969b198e44f7fbe1caa1347eca0e6/ISO-3950-2016.pdf#page=8): cuadrantes permanentes 1–4 con posiciones 1–8 y temporales 5–8 con posiciones 1–5. Los dibujos de esta aplicación son esquemáticos.

## Modelo de datos

Se conserva odontogramas como estado actual, sin sustituir su columna JSON. Se incorpora dental_v2:

~~~json
{
  "dental_v2": {
    "dentition": "mixta",
    "note": "Observación general registrada por la profesional",
    "teeth": {
      "11": {
        "note": "Observación de la pieza",
        "findings": [
          {
            "id": "UUID",
            "condition": "caries",
            "category": "hallazgo",
            "surface": "mesial"
          }
        ]
      }
    }
  }
}
~~~

Tabla nueva: clinica.odontograma_revisiones en PostgreSQL; odontograma_revisiones en SQLite de pruebas.

| Campo | Propósito |
| --- | --- |
| id | UUID único, coincide con la revisión confirmada del odontograma |
| paciente_id | FK a pacientes, eliminación restringida |
| profesional_id | FK nullable a users, se vuelve null si se elimina la cuenta |
| profesional_nombre | Nombre conservado en el momento de la evaluación |
| cita_id | FK opcional a agenda, eliminación restringida |
| solicitud_id | UUID único para idempotencia de la confirmación profesional |
| revision_anterior | Identificador de la revisión previa, nullable para el inicio |
| origen | evaluacion_confirmada o registro_anterior |
| datos | Snapshot JSON completo, incluidos namespaces anteriores |
| cambios | Cambios por pieza, con estado antes/después y superficies/hallazgos completos |
| piezas | Lista de piezas afectadas, permite filtrar su evolución |
| cambios_generales | Cambios de dentición y observación general |
| evaluada_en | Fecha disponible de evaluación/actualización del registro previo |
| created_at | Momento de incorporación al historial |

El índice paciente_id/created_at soporta listados por paciente. revision_anterior no se define como FK para permitir identificadores provenientes del contrato previo sin inventar registros. La cadena es construida por el servicio bajo bloqueo.

Migración: backend-api/database/migrations/2026_12_26_000001_create_odontograma_revisiones.php. Crea la tabla, relaciones, índice y un trigger PostgreSQL que rechaza DELETE y cambios de los campos clínicos/históricos. El modelo también rechaza update/delete. profesional_id queda fuera del trigger para permitir nullOnDelete; el nombre histórico permanece.

La cita debe ser médica, pertenecer al paciente y estar programada o completada. El servicio de agenda devuelve 409 si se intenta eliminar una cita vinculada al historial. La FK constituye la protección adicional en la base.

## Endpoints y permisos

Base /api/odontogramas/paciente/{pacienteId}.

| Método y ruta | Contrato y autorización |
| --- | --- |
| GET / | Contrato existente del odontograma; incorpora metadata de las últimas 20 revisiones y historial_total |
| GET /revisiones?page=1&pieza=11 | Doctora/asistente; metadata paginada a 20, sin snapshots completos; pieza es opcional |
| GET /revisiones/{revisionId} | Doctora/asistente; snapshot completo restringido al paciente de la ruta |
| POST /revisiones | Solo doctora; datos.dental_v2, revision_base, solicitud_id UUID y cita_id opcional |
| PUT / | Conservado para formato anterior; rechaza dental_v2 con 422 e indica el flujo de confirmación |
| DELETE / | Conservado para formato anterior, preservando sus antecedentes; rechaza la eliminación de dental_v2 con 409 |

Paciente y demás roles no reciben acceso clínico adicional. No se expone un endpoint para editar o eliminar snapshots históricos.

La respuesta de confirmación incluye message y data con el odontograma actualizado. Una revisión base obsoleta devuelve 409; la interfaz conserva el borrador. La anatomía, límites de texto, códigos FDI, categorías y duplicados se validan en el servidor. Sano no puede coexistir con otra condición en la misma superficie/categoría. El servidor exige indicar revisión para modificar un registro profesional existente.

Cada confirmación exitosa registra crear/actualizar en la auditoría existente, dentro de la transacción. Iniciar o abandonar un borrador local no genera un registro clínico en el servidor. Las correcciones se confirman como revisiones nuevas.

## Compatibilidad y transición

- La migración no reescribe datos anteriores ni genera evaluaciones retrospectivas.
- Al confirmar sobre un odontograma previo sin historial, se conserva un snapshot con origen registro_anterior, el contenido exacto disponible, su updated_at y su autor si constan. created_at identifica cuándo se archivó. No se atribuye una consulta clínica inexistente.
- frontend_web_v1 se convierte a la representación visual de trabajo conservando notas y condiciones; el namespace original permanece íntegro en el snapshot.
- Las raíces JSON desconocidas se preservan al combinar namespaces; un array anterior se conserva como formato_anterior cuando se inicia una evaluación profesional desde la web.
- Los datos no interpretables automáticamente siguen consultables en el detalle de otros formatos, también para la revisión histórica correcta.
- Los clientes anteriores mantienen GET y el formato general del recurso. Una escritura legacy no puede eliminar el namespace profesional ni sustituirlo por un array. El control de revisiones se conserva.
- El proyecto frontend contiene el cliente móvil y su documentación. La revisión de sus fuentes no encontró consumo de odontogramas; frontend/docs/2026-10-16-patient-mobile-app-design.md documenta que el odontograma no forma parte del alcance del paciente. No se modificó la aplicación móvil ni se afirma haber realizado un nuevo ensayo en un dispositivo móvil.
- La interfaz de edición antigua se retiró. Sus accesos redirigen al odontograma profesional. El contenido frontend_web_v1 se consulta como antecedente identificado y los snapshots previos siguen disponibles. Para editar dental_v2 es obligatorio el nuevo flujo; un intento por PUT recibe un error controlado.

## Pruebas de la entrega inicial, previas a la auditoría

Entorno: Windows, PHP 8.4.24, Node y dependencias del repositorio; PostgreSQL local desechable en 127.0.0.1:55432. Bases de prueba clinica_fase1_test y clinica_fase1_browser_e2e; API de navegador en 127.0.0.1:8011 y Vite en 127.0.0.1:5181. Solo pacientes y usuarios ficticios. Correo externo neutralizado en el entorno de pruebas. No se ejecutaron migraciones ni se introdujeron datos en la base real.

| Ejecución | Resultado real final |
| --- | --- |
| npm test | 85 archivos, 787 pruebas aprobadas; sin fallos ni omisiones |
| npm run build | TypeScript y Vite completados, código 0 |
| npm run lint | Oxlint completado, código 0 |
| php -d extension=gd -d extension=pdo_pgsql -d extension=pgsql vendor/bin/phpunit | 316 pruebas, 1935 aserciones; sin fallos ni omisiones |
| node e2e/dental-fase21.e2e.cjs | Escenario completo aprobado contra la API real y PostgreSQL de pruebas |
| Axe y desbordamiento horizontal | Sin violaciones de las reglas ejecutadas a 390, 768 y 1440 px en Chromium |
| Impresión histórica | PDF A4 de dos páginas; contenido y observaciones verificadas |

Para ejecutar la suite PostgreSQL se proporcionaron AGENDA_TEST_PGSQL_URL y CLINICA_TEST_PGSQL_URL apuntando a la base desechable; las pruebas verifican que el nombre termine en _test. El E2E usa la barrera assertDisposableEnvironment y las variables E2E_API_URL, E2E_BASE_URL, E2E_BACKEND_DIR, E2E_OUTPUT_DIR y QA_PASSWORD; no se publican credenciales.

Cobertura incorporada:

- Unitarias web: 32/20/52 posiciones, nombres temporales, superficies anatómicas, transición legacy sin mutar el original, comparación por pieza y cambios por UUID de hallazgo.
- Integración API: dos confirmaciones; reintento idempotente sin duplicado; conflicto con token obsoleto; observaciones; namespaces previos; auditoría; acceso denegado; validaciones; rutas antiguas protegidas; cita inválida y cita vinculada protegida.
- Historial con 45 evaluaciones: tres páginas 20/20/5, ausencia de duplicados entre páginas, filtro de pieza, listado sin datos completos y rechazo de un snapshot bajo otro paciente.
- PostgreSQL: migración con odontograma anterior; tabla inicialmente vacía; conservación exacta de la base anterior; trigger inmutable frente a UPDATE SQL directo; eliminación de la cuenta sin perder el nombre histórico. También se ejecutan las pruebas heredadas de esquemas, trazabilidad y concurrencia.
- Regresión: suites completas de la web y API sin retirar ni desactivar pruebas existentes.
- E2E: permanente/temporal/mixta; selección mediante flechas y superficie mediante Enter; hallazgos en 11 y 55; notas; fallo de red antes de confirmar sin pérdida del borrador; reintento; recarga; segunda revisión; comparación; evolución por pieza; primera revisión intacta; línea de tiempo con dos enlaces; revisión histórica; impresión y permisos.
- E2E concurrente: una segunda sesión API confirma mientras el navegador conserva el token anterior; el guardado de ese navegador recibe conflicto, conserva su nota y no incorpora una cuarta revisión.

Durante la validación se corrigieron diferencias de serialización entre PHP y JavaScript para notas vacías y mapas sin piezas, tratamiento de metadata sin snapshot, selección de superficies y contraste/foco. Una prueba nueva de cita necesitó aislar la creación de su fixture de los observers de notificación; las pruebas de notificaciones existentes se conservaron y se ejecutaron en la suite completa.

### Evidencias funcionales

Las evidencias adjuntas solo contienen un paciente ficticio:

- [Vista histórica de escritorio, 1440 px](evidencias-fase-2.1/odontograma-1440.png).
- [Vista histórica de tablet, 768 px](evidencias-fase-2.1/odontograma-768.png).
- [Vista histórica móvil web, 390 px](evidencias-fase-2.1/odontograma-390.png).
- [PDF de la primera evaluación histórica](evidencias-fase-2.1/odontograma-historico.pdf).
- [Resultados de API](evidencias-fase-2.1/api.txt), [resultados web](evidencias-fase-2.1/web.txt) y [compilación](evidencias-fase-2.1/build.txt) y [aceptación E2E](evidencias-fase-2.1/e2e.txt).

El script E2E crea un paciente nuevo en cada ejecución y verifica dos revisiones antes del ensayo concurrente. El historial completo termina con tres evaluaciones después de este último ensayo. Los IDs de las evidencias pueden variar entre ejecuciones.

## Decisiones clínicas pendientes de validación

La implementación no sustituye la revisión de la doctora. Debe confirmar:

1. Nombres, abreviaturas y organización del catálogo; elección de categorías para cada hallazgo o procedimiento.
2. Restricción inicial de ausente, implante, prótesis, extracción, endodoncia y corona a pieza completa, y regla de incompatibilidad de sano en la misma superficie/categoría.
3. Coexistencias posibles entre condiciones en piezas y superficies distintas y entre categorías; no se ha construido un motor de diagnóstico o de reglas clínicas completas.
4. Utilidad del esquema de cinco superficies, representación incisal, orientación y símbolos para su práctica. Las morfologías son ilustraciones simplificadas y no un modelo anatómico tridimensional.
5. Presentación simultánea de ambas denticiones en la configuración mixta; las piezas presentes o ausentes son decisión explícita de la profesional.
6. Contenido del documento impreso, observaciones y nomenclatura habitual del consultorio.

Estas validaciones son clínicas y de aceptación profesional; no se presentan como defectos técnicos pendientes de programación.

## Riesgos, límites y operación

- El borrador se conserva ante errores HTTP/red mientras permanezca abierta la página. Recargar, cerrar el navegador o confirmar el descarte lo pierde. No existe guardado de borradores entre sesiones; ningún dato clínico nuevo se escribe en localStorage/sessionStorage.
- La concurrencia impide sobrescrituras; la conciliación es manual. Consultar la versión actual requiere aceptar el descarte del borrador; la interfaz advierte este efecto.
- La cronología resumida muestra hasta 20 registros recientes para evitar cargar todo el historial. El historial dental paginado permite consultar y comparar los anteriores.
- La paginación se verificó con 45 revisiones. No se realizó una prueba de carga de miles de evaluaciones; antes de escalar conviene medir el filtro JSON de piezas y valorar un índice/tabla auxiliar según la carga real.
- Los snapshots repiten el JSON completo deliberadamente para preservar la evaluación exacta y los formatos ajenos. Deben incluirse en respaldos, políticas de acceso y conservación existentes.
- El catálogo es extensible mediante código tipado y validación backend; no se incorporó un administrador de catálogos.
- La prueba visual, accesibilidad automatizada e impresión se ejecutaron en Chromium. No equivalen a una certificación WCAG ni a validación en todos los navegadores/impresoras.
- No hay firma electrónica, sellado externo, exportación clínica normalizada ni certificación normativa en este alcance.
- El trigger protege campos clínicos frente a escrituras ordinarias. El administrador de PostgreSQL conserva sus facultades operativas; no se afirma protección frente a un administrador que retire las restricciones.

### Despliegue pendiente en el entorno real

No se ejecutó una migración sobre la base real. Para activar esta versión, el responsable debe verificar el respaldo y autorizar explícitamente la intervención de esa base. La migración debe aplicarse antes de servir las rutas que consultan el historial. Publicar primero API compatible y migración, luego la web, dentro del procedimiento de despliegue del proyecto. Confirmar las pruebas de humo con acceso autorizado y un paciente de prueba permitido.

El rollback de la migración elimina la tabla histórica: no debe ejecutarse en una base con evaluaciones sin un plan de conservación y respaldo. El retorno a una versión antigua del código requiere conservar los snapshots; no ejecutar down como un rollback rutinario.

## Matriz de implementación inicial, previa a la auditoría

| Requisito | Implementación y verificación | Estado |
| --- | --- | --- |
| RF-2.1-01 | Morfologías, FDI, cuadrantes, selección y leyenda; E2E, teclado y capturas | Implementado/verificado; simbología por validar |
| RF-2.1-02 | Permanente 32, temporal 20, mixta 52, sin borrar piezas; unitarias/E2E | Implementado/verificado |
| RF-2.1-03 | Esquema interactivo y superficies según anatomía; servidor y E2E | Implementado/verificado; esquema por validar |
| RF-2.1-04 | Catálogo tipado, categorías y múltiples hallazgos; validación API | Implementado/verificado; catálogo por validar |
| RF-2.1-05 | Detalle, observación, hallazgos y evolución de pieza; fecha/autor en cabecera de evaluación | Implementado/verificado |
| RF-2.1-06 | Snapshots íntegros, autor/fecha/cita/cambios, consulta histórica y protección SQL | Implementado/verificado |
| RF-2.1-07 | Nueva evaluación, borrador, revisión, confirmación, errores, idempotencia y conflictos | Implementado/verificado |
| RF-2.1-08 | Dos revisiones; cambios explícitos de hallazgos, notas y dentición; contexto antes/después | Implementado/verificado |
| RF-2.1-09 | Resumen, acceso contextual y cronología reciente con revisión específica | Implementado/verificado; límite reciente documentado |
| RF-2.1-10 | Impresión actual/histórica y detalle de piezas; PDF real | Implementado/verificado; aceptación de formato pendiente |
| RF-2.1-11 | Doctora escribe; asistente consulta; paciente denegado; auditoría atómica e inmutabilidad | Implementado/verificado |
| Compatibilidad | JSON anterior conservado, transición sin historia inventada y móvil sin cambios | Implementado/verificado en contratos y fuentes |
| Publicación | Ramas backend/frontend-web y verificación de hashes remotos | Ver sección siguiente |
| Producción | Base real sin intervenir | Pendiente de autorización y despliegue |
| Aprobación clínica | Revisión de la doctora del catálogo, símbolos y reglas | Pendiente de validación clínica |

## Archivos y responsabilidades

Backend, sincronizado en ambas ramas:

- app/Http/Controllers/Api/Clinica/DentalEvaluationController.php: consulta paginada, revisión individual, validación y confirmación.
- app/Http/Controllers/Api/Clinica/OdontogramaController.php: protección del flujo profesional.
- app/Models/OdontogramaRevision.php: casts y protección de inmutabilidad.
- app/Services/OdontogramaService.php: snapshot, transición, comparación de cambios, bloqueo e idempotencia.
- app/Services/AgendaService.php: preservación de citas vinculadas.
- database/migrations/2026_12_26_000001_create_odontograma_revisiones.php: persistencia y trigger.
- routes/api.php: rutas y permisos.
- tests/Feature/DentalEvaluationsTest.php y DentalHistoryPostgresTest.php: pruebas de la fase.
- tests/Feature/AuditoriaTransaccionesTest.php y Fase11OdontogramaTest.php: incorporación de la dependencia de migración en sus bases aisladas.

Web:

- src/features/patients/DentalWorkspace.tsx y dentalWorkspace.css: espacio de evaluación, superficies, revisiones e impresión.
- src/features/patients/dentalEvaluation.ts y dentalEvaluation.test.ts: modelo, catálogo, contratos y comparación.
- src/features/patients/odontogramDisplay.ts y odontogramService.ts: nombres FDI y metadata histórica.
- src/features/patients/OdontogramPreview.tsx: acceso desde la vista previa.
- src/features/patients/PatientSummarySection.tsx y patientSummary.ts: resumen y línea de tiempo.
- src/features/patients/PatientPrintView.tsx: compatibilidad de impresión con dental_v2.
- src/app/AppRouter.tsx: ruta profesional.
- e2e/dental-fase21.e2e.cjs: aceptación integral real.
- docs/auditoria-fase-2.1.md y evidencias-fase-2.1/: informe y evidencia ficticia.

## Commits y publicación de la entrega inicial

Los commits de código se publicaron mediante git push --atomic origin backend frontend-web, sin force push. Se comparó la salida de git ls-remote con los hashes locales y coincidió:

| Rama | Commit publicado | Contenido |
| --- | --- | --- |
| backend | [3063e305323c2bbec6c7d7a1e806092122735f16](https://github.com/Jordyfr2004/proyect_clinico/commit/3063e305323c2bbec6c7d7a1e806092122735f16) | API, migración y pruebas |
| frontend-web | [b37ed7ca5e001f3c8ee935ec02768934a8fb6a96](https://github.com/Jordyfr2004/proyect_clinico/commit/b37ed7ca5e001f3c8ee935ec02768934a8fb6a96) | Misma implementación de API |
| frontend-web | [ec1a8d0fc351e981b29d6d15c773e58cd39e9e8d](https://github.com/Jordyfr2004/proyect_clinico/commit/ec1a8d0fc351e981b29d6d15c773e58cd39e9e8d) | Interfaz, integración y E2E |

git diff backend frontend-web -- backend-api no presenta diferencias. El informe y sus evidencias se publican en un commit documental posterior al código; el historial enlazado permite identificar su hash sin intentar incluir el hash de un archivo dentro de sí mismo.

Enlaces: [rama web](https://github.com/Jordyfr2004/proyect_clinico/tree/frontend-web), [rama API](https://github.com/Jordyfr2004/proyect_clinico/tree/backend), [informe publicado](https://github.com/Jordyfr2004/proyect_clinico/blob/frontend-web/frontend-web/docs/auditoria-fase-2.1.md) e [historial de publicación](https://github.com/Jordyfr2004/proyect_clinico/commits/frontend-web/).

## Corrección de auditoría independiente — F-01, F-02 y F-03

Esta sección sustituye las afirmaciones anteriores que describían como vigente el editor legacy o el orden por fecha reducida. La entrega inicial a0ec4af/3063e30 no recibió aprobación definitiva: la auditoría independiente identificó dos defectos altos y uno medio. La fase continúa abierta y estas correcciones se presentan para una nueva revisión.

### Reproducción y causa

| Hallazgo | Evidencia previa a corregir | Causa técnica |
| --- | --- | --- |
| F-01, alta | La prueba del acceso anterior no encontraba la evaluación profesional y la UI legacy ofrecía guardar/eliminar | OdontogramPreview interpretaba solo frontend_web_v1 y mantenía su propio editor; el enlace “Vista anterior” reintroducía ese flujo |
| F-01, coherencia de caché | Una nueva respuesta del servidor no actualizaba la consulta del editor; la nota seguía siendo la anterior | DentalEditor inicializaba una copia local desde la primera respuesta y no conciliaba respuestas posteriores cuando estaba en consulta |
| F-02, alta | Fallaron la carga temporal y la apertura de una revisión temporal desde una permanente: el panel permanecía en 11 | selected y surface eran independientes de la dentición y revisión mostradas |
| F-03, media | La cronología web ordenó por UUID una evaluación más antigua del mismo día; la API devolvió fuera de secuencia 25 confirmaciones con hora congelada | buildTimeline descartaba la hora; ambos listados backend usaban created_at e id UUID como desempate |

Las pruebas nuevas se ejecutaron contra el comportamiento anterior y fallaron antes de aplicar las correcciones. Los resultados finales se detallan más abajo; los fallos intermedios se resolvieron, sin desactivar pruebas.

### Solución F-01: una fuente clínica y un solo editor

OdontogramPreview es ahora una adaptación de navegación: redirige a /pacientes/:id/odontograma usando el paciente del expediente. /diagnosticos?apartado=odontograma y el botón Odontograma de diagnósticos desembocan en la misma ruta. Diagnósticos sin apartado abre sus diagnósticos; no presenta un segundo odontograma. El encabezado, resumen, eventos históricos y enlaces del expediente mantienen el contexto del paciente. Se retiró “Vista anterior” del editor profesional.

El editor profesional presenta frontend_web_v1 dentro de “Antecedente del formato anterior · solo consulta”, separado del estado mostrado. No ofrece mutación ni eliminación de ese antecedente. La información de otros formatos continúa consultable y los snapshots conservan su contenido completo.

Una respuesta de consulta más reciente se incorpora al estado local si no existe una evaluación en edición, un borrador o un guardado en curso. Si hay edición, se conserva la revisión base y el borrador; un guardado obsoleto debe pasar por el control de concurrencia y recibir 409. No se reemplazan silenciosamente los cambios locales.

La impresión general del expediente prioriza dental_v2 antes de interpretar el namespace legacy, incluso cuando este último contiene datos que la vista anterior no interpreta. La impresión específica actual e histórica utiliza la evaluación seleccionada. Se verificaron todos estos accesos con un paciente anterior convertido a evaluación profesional.

### Solución F-02: selección derivada de la vista efectiva

La selección incluye pieza, superficie y contexto de dentición/revisión. Cada render comprueba que la pieza pertenezca al conjunto visible; si no, utiliza 51 para temporal y 11 para permanente/mixta. No hay un render interactivo con el panel anclado a una pieza oculta.

Cargar, recargar, cambiar de dentición, abrir una revisión histórica o volver al actual revalida la selección y restablece pieza completa como superficie. Las funciones de selección y modificación comprueban la pertenencia al gráfico activo. La superficie también debe pertenecer a la anatomía de la pieza seleccionada.

Cambiar la configuración no filtra ni elimina el mapa de hallazgos. Los datos de piezas ocultas permanecen en el snapshot; el backend sigue aceptando su conservación y mantiene la validación FDI y anatómica. La selección mediante flechas izquierda/derecha, arriba/abajo, Home y End opera solo sobre las piezas visibles.

### Solución F-03: instante completo y secuencia persistida

Se añadió la migración **2026_12_26_000002_add_dental_revision_sequence.php**; la migración publicada anteriormente no se reescribió. Incorpora:

| Campo o restricción | Función |
| --- | --- |
| secuencia | Número creciente por paciente, asignado bajo el bloqueo transaccional ya existente |
| orden_documentado | Distingue secuencia causal/documentada de un desempate de archivo cuyo orden clínico anterior no es recuperable |
| revision_dental_secuencia_unica | Unicidad paciente_id/secuencia |
| revision_dental_orden_inmutable | Trigger PostgreSQL que impide modificar ambos metadatos tras la migración |

La migración lee exclusivamente metadatos. Reconstruye precedencias usando revision_anterior y respeta las marcas disponibles de incorporación; actualiza únicamente secuencia y orden_documentado. No altera datos, cambios, piezas, observaciones, autores, evaluada_en ni created_at. La prueba PostgreSQL compara estos campos antes y después y comprueba la inmutabilidad SQL del orden nuevo.

Si hay registros sin relación causal y con la misma marca de incorporación, el desempate de archivo se fija para permitir paginación estable, pero se marca orden_documentado=false. La interfaz muestra “Orden anterior no documentado”. No se presenta ese desempate como una secuencia clínica conocida. Una cadena cíclica detiene la migración para revisión en lugar de inventar un orden.

OdontogramaRevision centraliza el criterio de lectura: fecha efectiva evaluada_en descendente, seguida por secuencia descendente; las fechas ausentes quedan identificadas y se sitúan después de las conocidas. Historial, filtro de pieza y metadata del expediente usan el mismo criterio. No se utiliza un UUID aleatorio para ordenar cronológicamente.

buildTimeline conserva el instante completo, obtiene la fecha/hora en America/Guayaquil y desempata por la secuencia del servidor. La hora se muestra con segundos; el instante completo se conserva para comparar también diferencias dentro del segundo. Los registros solo con fecha se identifican con “Hora no registrada”; los que carecen de fecha no reciben una marca ficticia. Los empates sin información suficiente mantienen el orden estable recibido del servidor.

### Revisión transversal de los once RF

Se revisaron los consumidores reales, las rutas, los contratos, la persistencia y los estados de error, además de las comprobaciones automatizadas. El E2E nuevo recorre un antecedente real dentro de la base de pruebas y tres evaluaciones profesionales; el E2E original vuelve a comprobar fallos de red, conflictos y primera revisión intacta.

| RF | Revisión después de corregir la auditoría | Evidencia y estado técnico |
| --- | --- | --- |
| 01, visual | Morfologías, arcadas, FDI y leyenda conservadas; un solo gráfico clínico actual | Unitarias, navegación y capturas; verificado |
| 02, denticiones | Permanente/temporal/mixta; selección válida en carga, recarga, cambio e histórico; datos ocultos conservados | Regresiones F-02 y ambos E2E; verificado |
| 03, superficies | Independencia de hallazgos; selección visual y por Enter; superficie reiniciada al cambiar pieza/contexto | Regresión histórica, E2E y validación API; verificado |
| 04, catálogo | Catálogo y categorías sin cambios clínicos; coexistencia y validaciones conservadas | Suite API y E2E de múltiples hallazgos; técnicamente verificado, aceptación clínica pendiente |
| 05, detalle | Pieza visible coherente con panel, nota, anatomía e historial | Pruebas temporal/mixta/histórica y teclado; verificado |
| 06, evolución | Snapshots intactos, secuencia persistida, lectura individual/paginada y filtro de pieza | Pruebas de 25/45 revisiones, migración PostgreSQL y E2E; verificado |
| 07, borradores | Confirmación, descarte, reintento, bloqueo de envío y 409 conservados | Pruebas migradas y E2E original con fallo de red/concurrencia; verificado |
| 08, comparación | Hallazgos agregados/retirados/modificados, notas, dentición y fechas completas | Unitarias y comparación entre temporal/mixta en E2E; verificado |
| 09, expediente | Accesos unificados, resumen actualizado y línea de tiempo ordenada con enlace específico | Regresiones F-01/F-03 y E2E por resumen/diagnósticos/historial/encabezado; verificado |
| 10, impresión | Estado profesional prioritario en expediente, actual e histórico | Tres PDF generados; texto clínico y ausencia de controles revisados; verificado en Chromium |
| 11, permisos/auditoría | Doctora modifica; asistente consulta; se mantienen 403, auditoría atómica y protección SQL | Suite completa y E2E con asistente; verificado |

Esta matriz describe implementación y verificación técnica. No constituye aprobación clínica, operativa o de la auditoría independiente.

### Requisitos no funcionales y límites

| Área | Comprobación y resultado |
| --- | --- |
| Integridad/trazabilidad | Datos clínicos anteriores intactos tras migración; snapshots y nuevo orden protegidos por PostgreSQL |
| Consistencia | Un solo editor, redirecciones verificadas y sincronización de respuestas de consulta sin descartar borradores |
| Concurrencia | Bloqueo por paciente y secuencia dentro de la misma transacción; idempotencia y conflicto de revisión siguen activos |
| Seguridad/autorización | No se ampliaron roles ni endpoints de mutación histórica; acceso ajeno y permisos mantienen cobertura |
| Compatibilidad | Migración aditiva, namespaces y formatos anteriores conservados; móvil sin modificaciones |
| Accesibilidad | Navegación dental por teclado y Enter en superficies; reglas Axe ejecutadas sin violaciones en Chromium |
| Adaptación | Comprobaciones a 390/768/1440 px en ambos E2E; corregido un desbordamiento de selectores producido por fechas completas |
| Rendimiento | Metadata paginada a 20, snapshot individual, índice único paciente/secuencia; escenarios de 25 y 45 revisiones sin duplicaciones u omisiones en páginas estáticas |
| Mantenibilidad | Criterio cronológico centralizado en el modelo y formato de fecha dental compartido; se retiró el editor duplicado |

Permanecen los límites declarados: borrador en memoria durante la sesión, conciliación manual, cronología resumida a las 20 revisiones recientes, catálogo ampliable por código y validación visual en Chromium. No se ejecutó un ensayo de carga de miles de revisiones. La migración carga metadatos por paciente y debe evaluarse en un respaldo de ensayo antes de un despliegue con historiales excepcionalmente grandes.

La paginación usa páginas por desplazamiento: la estabilidad comprobada corresponde a un conjunto sin nuevas inserciones entre lecturas. Si otro profesional confirma mientras se recorren páginas, se debe consultar nuevamente el historial. No se afirma que exista un cursor de lectura congelado entre sesiones.

Las decisiones clínicas de catálogo, símbolos, coexistencias, restricciones de pieza completa, configuración mixta e impresión permanecen pendientes de aprobación de la doctora. No se añadieron decisiones clínicas automáticas ni requisitos de Fase 2.2.

### Pruebas nuevas, migradas y resultados finales

- dentalAuditRegression.test.tsx: siete regresiones para acceso único, carga y registro temporal, histórico con otra dentición, orden por instante/secuencia, sincronización de caché en consulta, zona horaria/fechas incompletas y conservación de piezas al alternar dentición.
- DentalEvaluationsTest: caso nuevo con reloj congelado, 25 evaluaciones, dos páginas, resumen y evolución de pieza en orden real.
- DentalHistoryPostgresTest: migración de una cadena con UUID en orden contrario al real, igualdad de contenido/fechas antes y después, bloqueo SQL del nuevo orden y antecedentes ambiguos sin fecha inventada.
- OdontogramPreview.test.tsx, stage1Regression.test.tsx, stage43Clinical.test.tsx y patientPages.test.tsx migran las pruebas que dependían del editor retirado al flujo profesional. Se conservaron los casos de persistencia, datos desconocidos, lectura de asistente, ausencia de borrado, errores de conexión, conflicto, teclado, descarte, confirmación y rutas contextuales. No se eliminaron tests ni se usaron skip/only. Se corrigió el router simulado de una prueba que todavía redirigía a la interfaz retirada.
- dental-auditoria21.e2e.cjs añade el escenario integral solicitado con antecedente, tres confirmaciones, dentición temporal tras recarga, mixta, accesos, orden, comparación, PDF, permisos y Axe.
- dental-fase21.e2e.cjs conserva el escenario original y añade diagnóstico de desbordamiento cuando falla una comprobación responsive. Esa comprobación detectó selectores demasiado anchos al incorporar fechas completas; se ajustó su contenedor y se repitieron los E2E.

| Ejecución final | Resultado |
| --- | --- |
| npm test | 86 archivos y 794 pruebas aprobadas, sin fallos ni omisiones |
| npm run build | TypeScript/Vite, código 0 |
| npm run lint | Oxlint, código 0, sin avisos |
| PHPUnit en rama backend, con PostgreSQL de pruebas | 319 pruebas y 1975 aserciones, sin fallos ni omisiones |
| dental-auditoria21.e2e.cjs | Aprobado con código 0; antecedente conservado y tres evaluaciones profesionales |
| dental-fase21.e2e.cjs | Aprobado con código 0; incluye red fallida y conflicto concurrente |

Se usaron exclusivamente bases PostgreSQL locales desechables y pacientes ficticios. El marcador de la copia de la API se verificó antes de aplicar la nueva migración en la base del navegador. La suite de PostgreSQL verifica el sufijo _test antes de limpiar sus esquemas. La base real no se modificó.

### Evidencias de la corrección

- [Temporal histórica, 390 px](evidencias-fase-2.1/correccion-auditoria/auditoria-temporal-390.png), [768 px](evidencias-fase-2.1/correccion-auditoria/auditoria-temporal-768.png) y [1440 px](evidencias-fase-2.1/correccion-auditoria/auditoria-temporal-1440.png).
- PDF: [estado actual](evidencias-fase-2.1/correccion-auditoria/auditoria-actual.pdf), [evaluación temporal histórica](evidencias-fase-2.1/correccion-auditoria/auditoria-historica.pdf) e [impresión general del expediente](evidencias-fase-2.1/correccion-auditoria/auditoria-expediente.pdf). Se verificó el texto clínico normalizando saltos de línea; no aparecen controles de edición.
- Resultados: [API](evidencias-fase-2.1/correccion-auditoria/api.txt), [web](evidencias-fase-2.1/correccion-auditoria/web.txt), [build](evidencias-fase-2.1/correccion-auditoria/build.txt), [lint](evidencias-fase-2.1/correccion-auditoria/lint.txt), [E2E nuevo](evidencias-fase-2.1/correccion-auditoria/e2e-auditoria.txt) y [E2E original](evidencias-fase-2.1/correccion-auditoria/e2e-regresion.txt).

Las capturas y PDF corresponden exclusivamente a pacientes ficticios creados por el escenario. Las credenciales y archivos .env permanecen fuera del repositorio.

### Archivos modificados para esta corrección

API: OdontogramaRevision.php, OdontogramaService.php, DentalEvaluationController.php, la nueva migración 000002, DentalEvaluationsTest.php, DentalHistoryPostgresTest.php y las listas de dependencias de migración en AuditoriaTransaccionesTest.php/Fase11OdontogramaTest.php.

Web: OdontogramPreview.tsx, PatientDiagnosisSection.tsx, DentalWorkspace.tsx, dentalWorkspace.css, dentalDates.ts, dentalEvaluation.ts, odontogramService.ts, patientSummary.ts, PatientSummarySection.tsx, PatientPrintView.tsx, las pruebas y utilidades enumeradas arriba, ambos scripts E2E y este informe/evidencias.

### Publicación de las correcciones

Los cambios de código se publicaron con push atómico, sin force push, y se comprobó que los hashes remotos coinciden con los locales.

| Rama | Commit publicado | Contenido |
| --- | --- | --- |
| backend | [eb43a817e508fa68dfc764d81880f8709feba6d7](https://github.com/Jordyfr2004/proyect_clinico/commit/eb43a817e508fa68dfc764d81880f8709feba6d7) | Secuencia, cronología, migración y regresiones API/PostgreSQL |
| frontend-web | [ab899994cb8ef38d67088d09a137a15ba77034fc](https://github.com/Jordyfr2004/proyect_clinico/commit/ab899994cb8ef38d67088d09a137a15ba77034fc) | Misma API sincronizada |
| frontend-web | [3b98e107c86493b704799029c5c301e62303db31](https://github.com/Jordyfr2004/proyect_clinico/commit/3b98e107c86493b704799029c5c301e62303db31) | Correcciones F-01/F-02/F-03, interfaz, regresiones y E2E |

La comparación git diff backend frontend-web -- backend-api es vacía. Este informe y las evidencias se incorporan en un commit documental posterior; su hash puede consultarse en el [historial de la rama](https://github.com/Jordyfr2004/proyect_clinico/commits/frontend-web/). No se intenta incluir el hash del commit documental dentro de su propio contenido.

[Informe en GitHub](https://github.com/Jordyfr2004/proyect_clinico/blob/frontend-web/frontend-web/docs/auditoria-fase-2.1.md) · [web](https://github.com/Jordyfr2004/proyect_clinico/tree/frontend-web) · [API](https://github.com/Jordyfr2004/proyect_clinico/tree/backend).


La entrega queda disponible para una nueva auditoría. **No se declara cerrada ni definitivamente aprobada la Fase 2.1.** El despliegue real requiere autorización y respaldo conforme a las restricciones originales; no se realizó en esta intervención.
