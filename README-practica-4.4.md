# Práctica 4.4 · Estabilidad operativa y observabilidad

**IS-803 · Trabajo individual.** El grupo 06 comprueba la disponibilidad de Laravel y PostgreSQL y relaciona cada solicitud con sus registros. El grupo 07 comprueba el reparto y la recuperación de dos réplicas Laravel detrás de NGINX.

## Arquitectura

```mermaid
flowchart LR
    Windows["PowerShell / curl.exe<br/>Windows"]
    subgraph App["is803-practica44_aplicacion"]
        N["NGINX :8080<br/>upstream laravel_p44"]
        A["api1 :8000<br/>instance_id: api-1"]
        B["api2 :8000<br/>instance_id: api-2"]
    end
    subgraph Datos["is803-practica44_datos · interna"]
        P[("PostgreSQL :5432")]
        F["FTP :2121<br/>archivos clínicos"]
    end
    Windows -->|"127.0.0.1:8080"| N
    Windows -->|"127.0.0.1:8001"| A
    Windows -->|"127.0.0.1:8002"| B
    N -->|"proxy_pass /api/"| A
    N -->|"proxy_pass /api/"| B
    A -->|"SELECT 1 en /api/ready"| P
    B -->|"SELECT 1 en /api/ready"| P
    A --> F
    B --> F
```

Las dos réplicas usan la misma imagen Laravel y la misma base PostgreSQL del laboratorio. FTP conserva el soporte existente para los archivos del sistema clínico. PostgreSQL y FTP solo acceden a la red interna `datos`. NGINX solo accede a `aplicacion`. El proyecto Compose `is803-practica44` da nombres propios a los contenedores, ambas redes y los volúmenes `postgres_data`, `ftp_data` y `laravel_storage`. La práctica 4.3 puede continuar en el puerto 8083.

## Levantar el laboratorio

Ejecuta desde la raíz del worktree `practica-4-4-observabilidad`. Se necesita Docker Desktop en modo Linux, PowerShell y `curl.exe`. El primer build instala las dependencias definidas en el archivo de bloqueo de Composer. El bloque conserva las credenciales si ya existe el archivo local. La clave de Laravel y las contraseñas se generan localmente, y Git ignora ese archivo.

```powershell
$dotenv44 = '.env.practica-4.4'
if (!(Test-Path -LiteralPath $dotenv44)) {
    $rng44 = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $key44 = New-Object byte[] 32
        $db44 = New-Object byte[] 32
        $ftp44 = New-Object byte[] 32
        $rng44.GetBytes($key44)
        $rng44.GetBytes($db44)
        $rng44.GetBytes($ftp44)
        @(
            'P44_APP_KEY=base64:' + [Convert]::ToBase64String($key44)
            'P44_DB_PASSWORD=' + [BitConverter]::ToString($db44).Replace('-', '')
            'P44_FTP_PASSWORD=' + [BitConverter]::ToString($ftp44).Replace('-', '')
        ) | Set-Content -LiteralPath $dotenv44 -Encoding ascii
    } finally {
        $rng44.Dispose()
    }
}

$cfg = @('--env-file', '.env.practica-4.4', '-f', 'compose.practica-4.4.yml')
docker compose @cfg config --quiet
if ($LASTEXITCODE -ne 0) { throw 'La configuración de Compose es inválida' }
docker compose @cfg up -d --build --wait --wait-timeout 120
if ($LASTEXITCODE -ne 0) { throw 'El entorno no terminó de arrancar' }
docker compose @cfg exec -T api1 php artisan migrate --force --no-interaction
if ($LASTEXITCODE -ne 0) { throw 'Fallaron las migraciones' }
docker compose @cfg exec -T nginx nginx -t
```

Mantén el archivo de entorno mientras uses los mismos volúmenes. La contraseña inicial de PostgreSQL se aplica al crear su volumen. `docker compose @cfg stop` detiene el laboratorio. `docker compose @cfg down` retira sus contenedores y redes y conserva los volúmenes.

## Sondas y registros

| Consulta | Resultado esperado |
| --- | --- |
| `GET /api/health` | HTTP 200 y `status: ok` si Laravel atiende. Devuelve `instance_id` y conserva los campos `estado`, `instancia` y `fecha`. |
| `GET /api/ready` | Ejecuta `SELECT 1` en la conexión PostgreSQL de escritura. Devuelve HTTP 200 con `{"status":"ready"}` o HTTP 503 con `{"status":"unavailable"}`. |
| `GET /up` desde el contenedor | Docker lo usa para comprobar que el proceso Laravel responde. |

Las sondas llevan `Cache-Control: no-store`. El middleware conserva `X-Request-ID` y `X-Backend-Instance`. Para `X-Correlation-ID` acepta de 8 a 64 letras ASCII, dígitos o guiones. Si falta o es inválido, Laravel genera un UUID para el acceso directo y NGINX genera su propio identificador para el acceso por el proxy. Usa valores opacos para esta cabecera.

Laravel registra el instante, identificador, método, plantilla de ruta, código HTTP y duración de procesamiento en milisegundos. También anota la instancia en el contexto. El registro omite valores de parámetros, consultas de URL, cuerpos y cabeceras de autenticación. NGINX registra la duración, las instancias o direcciones involucradas y el código de cada intento con el mismo identificador de correlación. Los tiempos de NGINX están en segundos.

## Balanceo y reintentos

NGINX reparte las solicitudes por turnos entre dos servidores de igual peso. El bloque `upstream` comparte el estado de fallos entre procesos y vuelve a consultar el DNS de Docker cada 2 s. `max_fails=1` y `fail_timeout=5s` aplican a los fallos de comunicación observados. NGINX puede volver a intentar una solicitud por error de transporte o timeout, con un máximo de dos intentos y una ventana de 5 s para iniciar el reintento. Los límites son 2 s para conectar y 20 s entre operaciones de envío o lectura. Un HTTP 503 de Laravel se entrega al cliente.

El proxy mantiene deshabilitados los reintentos de un POST que ya se envió a una réplica. Si se pierde la respuesta después de confirmar una operación en PostgreSQL, un reenvío manual del cliente todavía puede duplicar sus efectos. `X-Correlation-ID` sirve para rastrear la solicitud. Una garantía de no duplicación requeriría una clave de idempotencia y un registro transaccional por operación. [Documentación de reintentos de NGINX](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream)

## Repetir las pruebas

```powershell
$salida44 = 'evidencias/practica-4.4-local/' + (Get-Date -Format 'yyyyMMdd-HHmmss')
& .\infraestructura\practica-4.4\probar.ps1 -Salida $salida44
```

El script prueba los dos puertos directos, mide las 18 solicitudes del grupo 06 y las 30 del grupo 07, ejecuta `nginx -t` y guarda los estados de Compose. Detiene y restaura únicamente `postgres` y `api2` de 4.4. Tras restaurar `api2` espera a que Docker la marque saludable y deja pasar 6 s antes de medir. Usa `%{time_total}` de curl, correlaciona las respuestas con los logs y devuelve un error si los resultados se apartan de lo esperado. Escribe en una carpeta nueva para conservar la ejecución anterior.

Consulta las tablas, el diagnóstico y los bloques listos para capturas en [EVIDENCIAS_PRACTICA_4.4.md](EVIDENCIAS_PRACTICA_4.4.md).

## Pruebas de Laravel

Después de construir la imagen, ejecuta las pruebas específicas en un contenedor temporal con su propia base SQLite de pruebas.

```powershell
$carpeta44 = (Get-Location).Path
$montaje44 = "type=bind,source=$carpeta44,destination=/practica44,readonly"
$pruebas44 = 'cp -a /practica44/backend-api/tests /practica44/backend-api/phpunit.xml . && composer install --prefer-dist --no-interaction --no-progress && echo APP_KEY= > .env.testing && php artisan key:generate --env=testing --force --no-interaction && php artisan test tests/Feature/ResilienciaTest.php tests/Feature/CorsTest.php tests/Feature/PasswordRecoveryTest.php'
docker run --rm --user root -e COMPOSER_ALLOW_SUPERUSER=1 --mount $montaje44 is803-practica44-api:local sh -lc $pruebas44
```
