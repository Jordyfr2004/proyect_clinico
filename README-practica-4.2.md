# Práctica 4.2 · Despliegue y automatización de flujos

## 1. Objetivo

Automatizar la instalación de dependencias, la validación sintáctica y las pruebas del backend Laravel mediante GitHub Actions. La demostración registra tres ejecuciones independientes de la rama `practica-4-2-ci`.

La rama parte de `practica-4-1-docker` en el commit `e6dadf9`. Su padre, `7afd324`, era el commit de `origin/backend` al preparar la práctica. La práctica 4.1 aporta la prueba del contrato de salud y el trabajo de aislamiento de la API con PHP 8.3 y Docker.

## 2. Pipeline y entorno de pruebas

[Ver el workflow](.github/workflows/ci.yml)

GitHub Actions inicia el workflow con `push` y `pull_request`. El trabajo usa `ubuntu-latest` y ejecuta los comandos desde `backend-api`. El token tiene permiso `contents: read` y el paso de descarga desactiva la persistencia de credenciales.

1. Configura PHP 8.3, Composer 2 y las extensiones de la suite. Instala las versiones de `composer.lock`, incluidas las dependencias de desarrollo, y verifica sus requisitos de plataforma.
2. Ejecuta `php -l` sobre los archivos `.php` registrados por Git en `backend-api` y sobre `artisan`.
3. Crea un `.env` temporal con `APP_ENV=testing`, genera `APP_KEY` y guarda la clave en el entorno de trabajo del runner.
4. Ejecuta `php artisan test --no-ansi --fail-on-skipped`. `phpunit.xml` usa SQLite en memoria para la mayoría de los casos. `AgendaConcurrenciaTest` usa conexiones reales a PostgreSQL. `EsquemasTrazabilidadTest` aplica las migraciones y comprueba los esquemas y triggers de auditoría.

El servicio PostgreSQL 17 se comprueba con `pg_isready` y publica su puerto en `127.0.0.1`. Las dos suites acceden a la base desechable `proyect_clinico_test` mediante `AGENDA_TEST_PGSQL_URL` y `CLINICA_TEST_PGSQL_URL`. Las pruebas de trazabilidad recrean esquemas y requieren una base de laboratorio cuyo nombre termine en `_test`.

La extensión `ftp` satisface a Flysystem. GD permite generar las imágenes PNG y JPEG de las pruebas. El almacenamiento FTP y el correo de Brevo se simulan, y la cola de pruebas es síncrona. Los únicos motores de base de datos usados son SQLite y PostgreSQL.

## 3. Comandos locales para PowerShell

Ejecuta los comandos desde la raíz de una copia de laboratorio, con Docker Desktop iniciado en modo Linux.

~~~powershell
$definition = @'
FROM php:8.3-cli
RUN apt-get update \
    && apt-get install -y --no-install-recommends git libjpeg62-turbo-dev libpng-dev libpq-dev unzip \
    && docker-php-ext-configure gd --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" ftp gd pdo_pgsql pgsql \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2.10.3 /usr/bin/composer /usr/local/bin/composer
WORKDIR /app
'@
$definition | docker build -t practica-4-2-php83 -
docker network create practica-4-2-ci-local
docker run --rm -d --name practica-4-2-postgres --network practica-4-2-ci-local `
    -e POSTGRES_DB=proyect_clinico_test -e POSTGRES_HOST_AUTH_METHOD=trust `
    --health-cmd 'pg_isready -h 127.0.0.1 -U postgres -d proyect_clinico_test' `
    --health-interval 3s --health-timeout 3s --health-retries 15 postgres:17
docker inspect --format '{{.State.Health.Status}}' practica-4-2-postgres
~~~

Cuando el estado sea `healthy`, instala las dependencias y ejecuta la suite. El volumen de Docker aloja `vendor` y el bloque conserva el `.env` de laboratorio si ya existe.

~~~powershell
$root = (Get-Location).Path
$pg = 'postgresql://postgres@practica-4-2-postgres:5432/proyect_clinico_test'
$commands = @'
set -euo pipefail
git config --global --add safe.directory /app
composer install --prefer-dist --no-interaction --no-progress
composer check-platform-reqs --no-interaction
if [ ! -e .env ]; then
    umask 077
    printf 'APP_ENV=testing\nAPP_KEY=\n' > .env
    php artisan key:generate --force --no-interaction
fi
git ls-files -z -- '*.php' artisan | xargs -0 -r -n 1 php -l
php artisan test --no-ansi --fail-on-skipped
'@
$commands | docker run --rm -i --network practica-4-2-ci-local `
    --mount "type=bind,source=$root,target=/app" `
    --mount 'type=volume,source=practica-4-2-vendor,target=/app/backend-api/vendor,volume-nocopy' `
    --workdir /app/backend-api -e COMPOSER_ALLOW_SUPERUSER=1 `
    -e "AGENDA_TEST_PGSQL_URL=$pg" -e "CLINICA_TEST_PGSQL_URL=$pg" `
    practica-4-2-php83 bash -s
~~~

## 4. Prueba de salud y ajustes previos al CI

`Tests\Feature\ResilienciaTest::test_health_reports_instance_and_services` llama a `GET /api/health`. Comprueba HTTP 200, la cabecera `X-Backend-Instance`, los campos `status` y `estado` en `ok`, la instancia `backend-prueba`, el estado de la base de datos en `ok` y el de archivos en `no_configurado`.

La petición HTTP local devolvió `200 OK`, con la cabecera `X-Backend-Instance: practica-4-2-local` y los estados esperados. Para reproducirla después de instalar las dependencias, inicia el servidor con el primer comando y ejecuta `curl.exe` cuando el servidor acepte conexiones.

~~~powershell
$root = (Get-Location).Path
docker run --rm -d --name practica-4-2-health `
    --mount "type=bind,source=$root,target=/app" `
    --mount 'type=volume,source=practica-4-2-vendor,target=/app/backend-api/vendor,volume-nocopy' `
    --workdir /app/backend-api -e BACKEND_INSTANCE=practica-4-2-local `
    -e DB_CONNECTION=sqlite -e 'DB_DATABASE=:memory:' `
    -p '127.0.0.1:8420:8000' practica-4-2-php83 `
    php artisan serve --host=0.0.0.0 --port=8000 --no-reload
curl.exe --noproxy '*' --silent --show-error --max-time 10 -i http://127.0.0.1:8420/api/health
docker stop practica-4-2-health practica-4-2-postgres
docker network rm practica-4-2-ci-local
~~~

La primera ejecución local sobre la rama base dio 157 aprobadas y 28 fallidas. Se habilitó GD con soporte PNG y JPEG, se incorporaron las migraciones vigentes que faltaban en la preparación de varias pruebas y se fijó el reloj de las pruebas de agenda en fechas coherentes con sus datos. La prueba de archivos pasó a usar un tipo desconocido para comprobar el HTTP 422, porque el contrato vigente admite `caso_clinico`. Las aserciones de concurrencia, validación y auditoría siguieron ejecutándose.

## 5. Fallo controlado, corrección y resultados

En el segundo commit se cambió `assertOk()` por `assertStatus(500)` en la prueba de salud. La API respondió HTTP 200 y PHPUnit registró `Expected response status code [500] but received 200.`. Una vez finalizada la ejecución fallida, se restauró `assertOk()` y se volvió a ejecutar la suite completa. El cambio y su corrección se limitaron a la expectativa de la prueba.

| Ejecución | Commit | GitHub Actions | Resultado | Aprobadas | Fallidas | Omitidas |
| --- | --- | --- | --- | ---: | ---: | ---: |
| Inicial | [66fac4b](https://github.com/Jordyfr2004/proyect_clinico/commit/66fac4b4ac2467bc1e3eb46abbeb5b96ff0d5a22) | [47588565761](https://github.com/Jordyfr2004/proyect_clinico/actions/runs/47588565761) | Éxito | 185 | 0 | 0 |
| Fallo controlado | [5c414e5](https://github.com/Jordyfr2004/proyect_clinico/commit/5c414e50abc6f74a4d3593d4b367e46302111bd4) | [47588727691](https://github.com/Jordyfr2004/proyect_clinico/actions/runs/47588727691) | Fallo | 184 | 1 | 0 |
| Corrección | [dc2ea4d](https://github.com/Jordyfr2004/proyect_clinico/commit/dc2ea4de49cc6d0677f722cc813f1300ec5993e6) | [47589016972](https://github.com/Jordyfr2004/proyect_clinico/actions/runs/47589016972) | Éxito | 185 | 0 | 0 |

Las tres ejecuciones completaron la validación de **152 archivos PHP**. La ejecución local corregida con PHP 8.3.37 y PostgreSQL 17.12 registró **185 pruebas aprobadas y 1.278 aserciones**. El commit de documentación incluye `[skip ci]` para incorporar los enlaces después de verificar las tres ejecuciones.

## 6. Evidencias para el informe

La carpeta local `evidencias` contiene los metadatos y registros completos descargados con GitHub CLI, las capturas de resumen de GitHub Actions y la respuesta HTTP local.

1. Muestra la lista del workflow filtrada por `practica-4-2-ci`, con la secuencia éxito, fallo y éxito. [Lista de ejecuciones](https://github.com/Jordyfr2004/proyect_clinico/actions/workflows/ci.yml?query=branch%3Apractica-4-2-ci)
2. Con una sesión iniciada en GitHub, abre el trabajo del fallo y expande **Ejecutar las pruebas de Laravel**. Captura el nombre de `ResilienciaTest`, la diferencia entre HTTP 500 y 200 y el resumen de la suite. [Trabajo del fallo controlado](https://github.com/Jordyfr2004/proyect_clinico/actions/runs/47588727691/job/145889823073)
3. Abre el trabajo de la corrección y expande **Validar sintaxis PHP** para mostrar la salida de `php -l`. Expande **Ejecutar las pruebas de Laravel** para mostrar las 185 aprobadas. [Trabajo de la corrección](https://github.com/Jordyfr2004/proyect_clinico/actions/runs/47589016972/job/145890740445)
4. Usa `02-health-http-local.log` para mostrar la línea `HTTP/1.1 200 OK`, la cabecera de instancia y el JSON devuelto.
