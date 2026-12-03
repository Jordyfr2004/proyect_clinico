# Práctica 3.4 – Arquitecturas reactivas y de eventos

**Estudiante:** Vera Mero Jereny Johnayker

## Objetivo

Implementar una arquitectura orientada a eventos en el
proyecto de aula del sistema clínico, permitiendo que
la creación de una solicitud genere dos reacciones
independientes.

## Implementación

Se incorporó el evento de dominio SolicitudCreada,
el cual contiene los siguientes atributos:

- solicitud_id
- fecha
- correlation_id

Los consumidores implementados son:

- RegistrarAuditoria: registra la creación de la solicitud
  y comprueba su existencia en la base de datos.
- NotificarResponsable: simula una notificación dirigida
  al responsable del consultorio.

Ambos consumidores se registran en AppServiceProvider
y reciben el mismo evento sin depender entre sí.

## Flujo de funcionamiento

1. Se recibe una petición POST /api/solicitudes.
2. Se valida el campo asunto.
3. Se genera un identificador de correlación UUID.
4. Se almacena la solicitud mediante una transacción.
5. Se confirma la transacción.
6. Se publica el evento SolicitudCreada.
7. Se ejecutan los dos consumidores.
8. Se devuelve una respuesta HTTP 201.

## Persistencia y publicación del evento

Se utilizó DB::transaction junto con la interfaz
ShouldDispatchAfterCommit para garantizar que el evento
se publique después de confirmar la transacción.

El consumidor de auditoría comprueba que la solicitud
exista en la base de datos y registra el nivel de
transacción durante su ejecución.

Los resultados obtenidos fueron:

- solicitud_persistida: true
- nivel_transaccion: 0

También se comprobó mediante una prueba automatizada
que, al realizar un rollback, no se publica el evento
ni se ejecutan los consumidores.

## Pruebas funcionales

Se crearon dos solicitudes:

1. Solicitud de materiales odontológicos.
2. Solicitud de mantenimiento de equipos.

Ambas devolvieron HTTP 201 y generaron dos reacciones
cada una, relacionadas mediante su correlation_id.

Se envió adicionalmente una solicitud con el asunto
vacío, obteniendo HTTP 422, sin almacenar información
ni generar nuevas reacciones.

## Pruebas automatizadas

Comando de ejecución:

    php artisan test --filter=SolicitudCreadaTest

Resultados:

- Creación de solicitud y dos reacciones: aprobado.
- Correlaciones diferentes: aprobado.
- Validación de solicitud inválida: aprobado.
- Publicación después del commit: aprobado.
- Rollback sin eventos ni reacciones: aprobado.

Total: 5 pruebas aprobadas y 66 aserciones.
Tiempo registrado: 0.59 segundos.

## Configuración del entorno

- PHP 8.4.24
- Laravel 12.69.2
- PHPUnit 11.5.56
- SQLite
- Consumidores síncronos

Se utilizó una base de datos SQLite independiente
para las pruebas funcionales y SQLite en memoria
para las pruebas automatizadas.

Para reproducir la práctica, configurar el archivo .env
con DB_CONNECTION=sqlite y DB_DATABASE apuntando a
un archivo SQLite local existente.

Configurar adicionalmente:

    SESSION_DRIVER=array
    CACHE_STORE=array
    QUEUE_CONNECTION=sync
    BROADCAST_CONNECTION=log

Ejecutar únicamente la migración de la práctica:

    php artisan migrate --path=database/migrations/2026_12_02_221925_create_solicitudes_table.php

Iniciar el servidor local:

    php artisan serve --host=127.0.0.1 --port=8000

La ruta de laboratorio está disponible únicamente
en los entornos local y testing.

## Conclusión

La implementación permitió comprobar el funcionamiento
del patrón publicador/suscriptor, desacoplando el
registro de solicitudes de sus respectivas reacciones.

Los identificadores de correlación facilitaron el
seguimiento de los eventos, mientras que las pruebas
confirmaron que la publicación ocurre después de
guardar y confirmar los datos correctamente.

