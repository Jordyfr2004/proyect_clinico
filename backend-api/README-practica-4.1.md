# Práctica 4.1 · Arquitecturas de ejecución y aislamiento

Los comandos están escritos para PowerShell en Windows. Ejecútalos desde `proyect_clinico/backend-api`, con Docker Desktop iniciado en modo Linux y los puertos 8000 y 8001 libres. La imagen ejecuta el servidor de desarrollo de Laravel para el laboratorio.

## 1. Preparar el entorno y probar Laravel localmente

```powershell
git branch --show-current
php -v
php artisan --version
composer --version
docker version --format 'Cliente {{.Client.Version}} / Motor {{.Server.Version}}'
docker compose version

if (!(Test-Path -LiteralPath .env.docker)) {
    Copy-Item -LiteralPath .env.docker.example -Destination .env.docker
}
git check-ignore -v -- .env .env.docker
```

En una copia nueva que todavía carezca de `vendor`, ejecuta `composer install` antes de generar la clave. Cuando crees `.env.docker` por primera vez o quieras renovar la clave del laboratorio, ejecuta lo siguiente. Artisan escribe la clave en el archivo privado y solo muestra la confirmación.

```powershell
php artisan key:generate --env=docker --no-interaction
php artisan serve --env=docker --host=127.0.0.1 --port=8000 --tries=1
```

`--env=docker` selecciona `.env.docker` en Artisan. `APP_ENV=docker` permite que el proceso HTTP también lo seleccione y mantiene el `.env` habitual disponible para el proyecto clínico. Usa una sesión sin variables `APP_*`, `DB_*` o `FTP_*` heredadas de otro despliegue. Si existe `bootstrap/cache/config.php`, puedes seleccionar una ruta de caché independiente en esa sesión con `$env:APP_CONFIG_CACHE = 'bootstrap/cache/config-practica-4-1.php'` antes de ejecutar Artisan.

Desde una segunda terminal:

```powershell
curl.exe --noproxy '*' --max-time 5 -i http://127.0.0.1:8000/api/health
```

La respuesta debe incluir `HTTP/1.1 200 OK`, `status` y `estado` con valor `ok`, e `instancia` y `X-Backend-Instance` con valor `is803-api-local`. `servicios.base_datos.estado` debe ser `ok` y `servicios.archivos.estado`, `no_configurado`. Detén el servidor local con `Ctrl+C` para liberar el puerto 8000.

## 2. Construir y verificar la imagen

```powershell
docker build --progress=plain -t is803-api:v1 .
docker image ls is803-api:v1
docker run --rm is803-api:v1 php -v
docker run --rm is803-api:v1 php -m | Select-String '^(ftp|pcntl|pdo_pgsql|pdo_sqlite|sqlite3|mbstring|dom|xml)$'
docker run --rm is803-api:v1 composer check-platform-reqs --lock --no-interaction
```

El build instala las dependencias bloqueadas con `composer install --no-dev` y comprueba los requisitos de todo `composer.lock` en PHP 8.3, incluidos los declarados para desarrollo. SQLite, `mbstring` y XML ya están en `php:8.3-cli`. Se añaden `ftp` para Flysystem, `pdo_pgsql` para mantener disponible el controlador de PostgreSQL, y `pcntl` para que Artisan atienda la señal de parada. Laravel se ejecuta con el usuario `www-data`. [Imagen oficial de PHP](https://hub.docker.com/_/php) · [Comandos de Composer](https://getcomposer.org/doc/03-cli.md#check-platform-reqs)

`.dockerignore` admite el código y los manifiestos del backend y excluye los archivos de entorno, credenciales habituales, cachés, datos, dependencias locales y archivos de trabajo. Verifica los archivos y las variables de la **imagen** con comandos que muestran únicamente el resultado de la comprobación. Docker recibe la clave del laboratorio al crear los contenedores mediante `--env-file`. [Contexto de construcción de Docker](https://docs.docker.com/build/concepts/context/#dockerignore-files)

```powershell
git check-ignore -v -- .env .env.docker
docker run --rm is803-api:v1 sh -ec 'test ! -e .env && test ! -e .env.docker && test ! -e .env.docker.example && test ! -e auth.json && test ! -e vendor/bin/phpunit && echo Archivos_privados_y_PHPUnit_ausentes'
$imageEnv = docker image inspect is803-api:v1 --format '{{json .Config.Env}}' | ConvertFrom-Json
$secretEnv = $imageEnv | ForEach-Object { ($_ -split '=', 2)[0] } |
    Where-Object { $_ -match '^(APP_KEY|APP_PREVIOUS_KEYS|COMPOSER_AUTH|DB_(PASSWORD|URL)|FTP_PASSWORD|BREVO_API_KEY)$' }
if ($secretEnv) { throw 'La imagen contiene variables privadas' }
'OK: variables privadas ausentes de la imagen'
```

## 3. Iniciar dos contenedores independientes

Si ya creaste los contenedores de esta práctica, detén y retira únicamente esas dos instancias con `docker stop is803-api-1 is803-api-2` y `docker rm is803-api-1 is803-api-2`. Luego ejecuta:

```powershell
docker run -d --name is803-api-1 --env-file .env.docker -e BACKEND_INSTANCE=is803-api-1 -p 127.0.0.1:8000:8000 is803-api:v1
docker run -d --name is803-api-2 --env-file .env.docker -e BACKEND_INSTANCE=is803-api-2 -p 127.0.0.1:8001:8000 is803-api:v1
docker ps --filter name=is803-api --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
docker inspect --format '{{.Name}} imagen={{.Image}} pid={{.State.Pid}} estado={{.State.Status}}' is803-api-1 is803-api-2
```

Ambos procesos escuchan en `0.0.0.0:8000` dentro de su contenedor. En el anfitrión, la primera instancia se publica en `127.0.0.1:8000` y la segunda en `127.0.0.1:8001`. La salida de `inspect` debe mostrar el mismo identificador de imagen, PID distintos y ambas instancias en estado `running`.

```powershell
curl.exe --noproxy '*' --max-time 5 -i http://127.0.0.1:8000/api/health
curl.exe --noproxy '*' --max-time 5 -i http://127.0.0.1:8001/api/health
```

Cada petición debe devolver HTTP 200, `status: ok` y el identificador de la instancia correspondiente tanto en `instancia` como en `X-Backend-Instance`.

## 4. Detener una instancia y recuperarla

```powershell
docker stop is803-api-1
docker ps -a --filter name=is803-api --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
docker inspect --format '{{.Name}} estado={{.State.Status}} salida={{.State.ExitCode}} pid={{.State.Pid}}' is803-api-1 is803-api-2
curl.exe --noproxy '*' --connect-timeout 2 --max-time 5 -i http://127.0.0.1:8000/api/health
"Código de salida de curl en 8000: $LASTEXITCODE"
curl.exe --noproxy '*' --max-time 5 -i http://127.0.0.1:8001/api/health
```

La primera instancia debe quedar en `Exited (0)` y el puerto 8000 debe rechazar la conexión (`curl` 7, sin respuesta HTTP). El puerto 8001 debe seguir devolviendo HTTP 200 con `is803-api-2`, cuyo PID permanece igual durante la detención.

```powershell
docker start is803-api-1
docker ps --filter name=is803-api --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
curl.exe --noproxy '*' --max-time 5 -i http://127.0.0.1:8000/api/health
curl.exe --noproxy '*' --max-time 5 -i http://127.0.0.1:8001/api/health
```

Cuando Artisan complete el arranque, ambos puertos deben volver a responder HTTP 200. Si la primera petición llega antes de que el servidor esté listo, repite el `curl` de ese puerto.

## Orden de las capturas

1. Rama actual y versiones de PHP, Laravel, Composer, Docker y Compose de la sección 1.
2. Respuesta HTTP local del puerto 8000 con `is803-api-local` y `status: ok`.
3. Final del build, etiqueta `is803-api:v1` y comprobación de PHP 8.3 y del archivo de bloqueo de Composer.
4. Comprobaciones de exclusión de `.env` y `.env.docker` en Git y de archivos y variables privados en la imagen. Usa solo las salidas filtradas de la sección 2.
5. Dos contenedores en ejecución con los dos puertos, el mismo identificador de imagen y PID distintos.
6. Ambas respuestas HTTP 200 con sus identificadores de instancia en encabezado y JSON.
7. `is803-api-1` detenida, rechazo de conexión en 8000 y HTTP 200 en 8001.
8. `is803-api-1` arrancada de nuevo y HTTP 200 en ambos puertos.

## Alcance de las comprobaciones

- El controlador ejecuta `SELECT 1` contra la conexión configurada. En el laboratorio, SQLite abre `:memory:` y ejecuta la consulta en esa conexión. FTP se declara `no_configurado` porque `FTP_HOST` está vacío. El campo `status` reproduce `estado`, incluidos `degradado` con HTTP 200 por FTP caído y `error` con HTTP 503 por base de datos caída.
- Cada conexión a `:memory:` crea una base independiente. Se pierde al cerrarse la conexión y se abre vacía en una nueva conexión. Las tablas creadas desde una ejecución de Artisan se perderían al acabar ese comando. Esta prueba de salud no necesita tablas ni datos clínicos. [Bases SQLite en memoria](https://www.sqlite.org/inmemorydb.html)
- Las sesiones y la caché usan arreglos en memoria y la cola ejecuta los trabajos en el proceso que los solicita. Los archivos escritos en la capa del contenedor pueden sobrevivir a `docker stop` y `docker start` del mismo contenedor. Para conservarlos tras eliminar y recrear un contenedor se necesita almacenamiento persistente, como un volumen.
- La detención y recuperación verifican ciclos de vida independientes de dos procesos con la misma imagen en un solo anfitrión. Para evaluar tolerancia a fallos del anfitrión, acceso a servicios clínicos compartidos o conmutación automática harían falta otras pruebas y una topología distinta.

Para repetir las pruebas de regresión del endpoint desde PowerShell, selecciona el entorno del laboratorio y ejecuta la clase de resiliencia. El canal `null` en este bloque evita que las excepciones provocadas por las propias pruebas llenen la terminal. PHPUnit sigue reportando fallos y su código de salida.

```powershell
$previousLogChannel = $env:LOG_CHANNEL
$env:LOG_CHANNEL = 'null'
try {
    php artisan test --env=docker --filter=ResilienciaTest
} finally {
    $env:LOG_CHANNEL = $previousLogChannel
}
```
