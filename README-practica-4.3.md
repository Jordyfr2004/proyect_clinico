# Práctica 4.3 · Gestión de configuraciones y aprovisionamiento de entornos

**Asignatura IS-803.** El entorno aprovisiona cinco nodos del proyecto clínico con Docker Compose. La práctica comprueba el recorrido HTTP por un proxy inverso, el acceso de Laravel a PostgreSQL y FTP, y el aislamiento de PostgreSQL frente al cliente.

## Arquitectura

```mermaid
flowchart LR
    Windows["Windows<br/>127.0.0.1:8083"]
    subgraph Acceso["Red acceso"]
        Cliente["cliente<br/>BusyBox"]
        Proxy["proxy<br/>NGINX :8080"]
    end
    subgraph Aplicacion["Red aplicacion · interna"]
        Laravel["backend<br/>Laravel :8000"]
    end
    subgraph Datos["Red datos · interna"]
        PG["postgres<br/>PostgreSQL :5432"]
        FTP["archivos<br/>FTP :2121 y :60000–60009"]
    end
    Windows -->|Puerto publicado| Proxy
    Cliente -->|HTTP en acceso| Proxy
    Proxy -->|HTTP en aplicacion| Laravel
    Laravel -->|SQL en datos| PG
    Laravel -->|FTP pasivo en datos| FTP
```

Direcciones observadas el 6 de diciembre de 2026. Docker asigna las IP al crear los contenedores. La configuración usa los nombres de servicio para que una IP nueva no requiera editar archivos.

| Servicio | Responsabilidad | Red e IP observada | Puerto interno TCP | Puerto publicado |
| --- | --- | --- | --- | --- |
| `cliente` | Ejecuta las pruebas HTTP y TCP desde un contenedor independiente. | `acceso` `172.18.0.2` | — | — |
| `proxy` | Recibe las solicitudes HTTP y las reenvía a Laravel. | `acceso` `172.18.0.3`, `aplicacion` `172.20.0.3` | `8080` | `127.0.0.1:8083` |
| `backend` | Ejecuta Laravel y accede a los datos clínicos y a los archivos. | `aplicacion` `172.20.0.2`, `datos` `172.19.0.4` | `8000` | — |
| `postgres` | Guarda la base de datos del entorno. | `datos` `172.19.0.2` | `5432` | — |
| `archivos` | Sirve archivos por FTP autenticado con transferencia pasiva. | `datos` `172.19.0.3` | `2121`, `60000–60009` | — |

`acceso` conecta el cliente con NGINX y admite la publicación del puerto de NGINX en el bucle local de Windows. `aplicacion` es una red interna compartida solo por NGINX y Laravel. `datos` es una red interna compartida por Laravel, PostgreSQL y FTP. El cliente queda fuera de ambas redes internas, y NGINX queda fuera de `datos`.

Una solicitud `GET /api/health` sale de `cliente` hacia `http://proxy:8080` en `acceso`. NGINX usa el DNS de Docker (`127.0.0.11`) para resolver `backend` y reenvía la misma ruta y los parámetros de consulta a `backend:8000` por `aplicacion`. `proxy_set_header Host $host` conserva el nombre del host solicitado, y `proxy_set_header X-Request-ID $request_id` envía el identificador generado por NGINX. Laravel devuelve ese identificador en la respuesta. `nginx.conf` registra ambos valores para correlacionar la petición. Desde Windows, el recorrido empieza en `http://127.0.0.1:8083/api/health` y continúa por el mismo proxy.

## Configuración y dependencias

- [Compose](compose.practica-4.3.yml) usa el proyecto `is803-practica43` y define los servicios, las redes y los volúmenes. El volumen `postgres_data` conserva la base y sus migraciones, `ftp_data` conserva los archivos del servidor y `laravel_storage` conserva el almacenamiento local de la aplicación.
- [Configuración NGINX](infraestructura/practica-4.3/nginx.conf) se monta en solo lectura en `/etc/nginx/conf.d/default.conf`. Atiende `/api/` y devuelve HTTP 404 para las demás rutas.
- [Dockerfile de Laravel](backend-api/Dockerfile) reutiliza PHP 8.3, `composer.lock`, `pdo_pgsql`, `ftp` y `pcntl` de la práctica 4.1. El contenedor usa el servidor de desarrollo de Artisan para este laboratorio.
- [Configuración de carga PHP](infraestructura/practica-4.3/php-upload.ini) admite archivos de hasta 20 MiB, como la API clínica. El límite de 22 MiB en PHP y NGINX deja espacio para los campos y encabezados del formulario.
- [Dockerfile de FTP](servidor_ftp/Dockerfile.practica-4.3) reutiliza Python 3.12, `pyftpdlib==2.2.0`, `server.py` y `archivos/prueba_servidor.txt`. Docker copia el archivo de prueba al inicializar el volumen por primera vez. El FTP de esta práctica usa la red privada de Docker.
- Se usaron Docker Desktop en modo Linux con motor `29.7.2`, Docker Compose `v5.5.1`, NGINX `1.28.3`, PostgreSQL `17` y BusyBox `1.37.0`. PowerShell y `curl.exe` permiten ejecutar las comprobaciones desde Windows. El primer build requiere acceso a los registros de imágenes y repositorios de paquetes.

| Variable de `.env.practica-4.3` | Uso |
| --- | --- |
| `P43_PROXY_PORT` | Puerto local de Windows. Por defecto `8083`. |
| `P43_DB_NAME`, `P43_DB_USER` | Nombre de base y rol para el laboratorio. |
| `P43_FTP_USER` | Usuario que comparte Laravel con el nodo FTP. |
| `P43_APP_KEY` | Clave de Laravel en formato `base64:`. |
| `P43_DB_PASSWORD`, `P43_FTP_PASSWORD` | Contraseñas generadas localmente para la base y el FTP. |

El ejemplo versionado deja los tres valores privados vacíos. Git ignora `.env.practica-4.3`. Conserva la clave de Laravel y los valores de conexión mientras uses el mismo volumen PostgreSQL. El usuario y la contraseña iniciales de PostgreSQL se aplican al crear su volumen. Para las capturas usa los comandos filtrados de [EVIDENCIAS_PRACTICA_4.3.md](EVIDENCIAS_PRACTICA_4.3.md).

## Levantar y detener el entorno

Ejecuta los comandos desde la raíz de la rama `practica-4-3-aprovisionamiento` con Docker Desktop iniciado. El bloque genera los valores privados una vez y conserva el archivo en ejecuciones posteriores. Si `8083` está ocupado, edita solo `P43_PROXY_PORT` en el archivo local antes de levantar el entorno.

```powershell
$dotenv = '.env.practica-4.3'
if (!(Test-Path -LiteralPath $dotenv)) {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $key = New-Object byte[] 32
        $db = New-Object byte[] 32
        $ftp = New-Object byte[] 32
        $rng.GetBytes($key)
        $rng.GetBytes($db)
        $rng.GetBytes($ftp)
        (Get-Content -LiteralPath "$dotenv.example") `
            -replace '^P43_APP_KEY=$', ('P43_APP_KEY=base64:' + [Convert]::ToBase64String($key)) `
            -replace '^P43_DB_PASSWORD=$', ('P43_DB_PASSWORD=' + ([BitConverter]::ToString($db) -replace '-', '')) `
            -replace '^P43_FTP_PASSWORD=$', ('P43_FTP_PASSWORD=' + ([BitConverter]::ToString($ftp) -replace '-', '')) |
            Set-Content -LiteralPath $dotenv -Encoding ascii
    } finally {
        $rng.Dispose()
    }
}

$cfg = @('--env-file', '.env.practica-4.3', '-f', 'compose.practica-4.3.yml')
docker compose @cfg config --quiet
if ($LASTEXITCODE -ne 0) { throw 'La configuración de Compose es inválida' }
docker compose @cfg up -d --build --wait --wait-timeout 120
if ($LASTEXITCODE -ne 0) { throw 'El entorno no terminó de arrancar' }
docker compose @cfg exec -T backend php artisan migrate --force --no-interaction
```

Para detener los cinco servicios conservando contenedores y volúmenes, ejecuta `docker compose @cfg stop`. `docker compose @cfg down` retira los contenedores y las redes de esta práctica y conserva los volúmenes. El comando de arranque recrea el entorno cuando corresponda y `migrate` aplica únicamente las migraciones pendientes.

## Comprobaciones y resultados

Los enlaces llevan al bloque exacto de PowerShell que se ejecutó para cada prueba. Las comprobaciones HTTP devolvieron `status=ok`, con `base_datos` y `archivos` en `ok` y `X-Backend-Instance: is803-p43-backend`.

| Prueba | Comando o bloque de comandos | Resultado observado |
| --- | --- | --- |
| A · Cinco contenedores | [Estado con `docker compose ps -a`](EVIDENCIAS_PRACTICA_4.3.md#2-cinco-contenedores-en-ejecución) | Los cinco en ejecución. NGINX, Laravel, PostgreSQL y FTP en `healthy`. El cliente permanece en ejecución para ejecutar pruebas bajo demanda. |
| B · NGINX → Laravel | [`docker compose @cfg exec -T proxy wget -Y off -S -T 5 -O - http://backend:8000/api/health`](EVIDENCIAS_PRACTICA_4.3.md#4-comunicación-directa-entre-nginx-y-laravel) | HTTP `200 OK` directo de Laravel. |
| C · Sintaxis NGINX | [`docker compose @cfg exec -T proxy nginx -t`](EVIDENCIAS_PRACTICA_4.3.md#5-validación-mediante-nginx--t) | `syntax is ok` y `test is successful`. |
| D · Recarga NGINX | [`docker compose @cfg exec -T proxy nginx -s reload`](EVIDENCIAS_PRACTICA_4.3.md#6-recarga-de-nginx) | Código `0` y nuevos procesos de trabajo. El cliente recibió HTTP 200 después de la recarga. |
| E · Cliente → NGINX | [`docker compose @cfg exec -T cliente wget -Y off -S -T 5 -O - http://proxy:8080/api/health`](EVIDENCIAS_PRACTICA_4.3.md#7-consulta-desde-el-cliente-por-el-proxy) | HTTP `200 OK`. El `Host` observado fue `proxy`. `request_id` y `upstream_request_id` coincidieron en el log. |
| F · Windows → NGINX | [Consulta con `curl.exe`](EVIDENCIAS_PRACTICA_4.3.md#8-consulta-desde-el-anfitrión) | HTTP `200 OK` desde `127.0.0.1:8083`. |
| G · Laravel → PostgreSQL | [Consulta Laravel `SELECT 1`](EVIDENCIAS_PRACTICA_4.3.md#9-conexión-permitida-de-laravel-a-postgresql) | `controlador=pgsql resultado=1 servidor=172.19.0.2:5432`. PHP cargó `pdo_pgsql` y `ftp`. |
| H · Cliente → PostgreSQL | [Prueba TCP con límite e IP privada](EVIDENCIAS_PRACTICA_4.3.md#10-conexión-bloqueada-del-cliente-a-postgresql) | `172.19.0.2:5432` agotó el tiempo de espera. `nc` devolvió código `1`. |
| I · Puertos de Windows | [Consulta con `docker port` e `inspect`](EVIDENCIAS_PRACTICA_4.3.md#11-puertos-publicados) | Solo NGINX publicó un puerto. El mapa de PostgreSQL devolvió `{"5432/tcp":null}`. |
| J · Laravel → FTP | [Lectura del archivo con `Storage::disk('ftp')`](EVIDENCIAS_PRACTICA_4.3.md#12-lectura-desde-laravel-en-el-servidor-de-archivos) | Laravel leyó `prueba_servidor.txt` y recibió `Servidor FTP operativo correctamente.` |
| K · Reinicio | [Bloque de reinicio y verificación](#reinicio-de-los-cinco-servicios) | Se reiniciaron los cinco contenedores. Tras el arranque, el proxy devolvió HTTP 200, persistieron las 39 migraciones y Laravel volvió a leer el archivo FTP. |

### Reinicio de los cinco servicios

```powershell
$ids = @(docker compose @cfg ps -q)
docker inspect --format '{{.Name}} iniciado={{.State.StartedAt}}' $ids
docker compose @cfg restart
docker compose @cfg up -d --no-build --wait --wait-timeout 90
docker inspect --format '{{.Name}} iniciado={{.State.StartedAt}}' $ids
docker compose @cfg ps
$proxyAddress = docker compose @cfg port proxy 8080
curl.exe --noproxy '*' --max-time 10 --silent --show-error --fail-with-body -i "http://$proxyAddress/api/health"
docker compose @cfg exec -T backend php artisan migrate:status --no-ansi
```

Repite los bloques [9](EVIDENCIAS_PRACTICA_4.3.md#9-conexión-permitida-de-laravel-a-postgresql) y [12](EVIDENCIAS_PRACTICA_4.3.md#12-lectura-desde-laravel-en-el-servidor-de-archivos) para volver a consultar PostgreSQL y leer el archivo tras el reinicio.

### Regresión de Laravel

`php artisan test --filter=ResilienciaTest` aprobó 7 pruebas y 30 aserciones con PHP 8.3 en Docker. Se compararon también la base de la práctica 4.1 y la rama 4.3 con la misma imagen, las mismas dependencias de desarrollo y la misma configuración de pruebas.

| Ejecución | Resultado en cada rama |
| --- | --- |
| `php artisan test --compact` con SQLite | 141 aprobadas, 23 omitidas y los mismos 21 fallos. Entre las causas observadas hubo fechas de prueba que ya habían pasado y tablas ausentes en los esquemas SQLite de prueba. |
| `php artisan test --compact --filter='ResilienciaTest\|EsquemasTrazabilidadTest\|AgendaConcurrenciaTest'` con una base PostgreSQL temporal | 27 aprobadas y los mismos 3 fallos de `AgendaConcurrenciaTest`. Uno de los casos devolvió HTTP 500 por ausencia de la tabla `notificaciones_clinica` en su esquema de prueba. |

### Dificultades y soluciones

- El motor Linux de Docker Desktop estaba apagado y la CLI devolvió un error de conexión a la canalización. `docker desktop start --detach` inició el motor. `docker version` confirmó que el servidor respondía antes del build.
- Windows ya tenía un PostgreSQL local escuchando en `5432`. El laboratorio usa un volumen y una red propios y solo publica NGINX en `127.0.0.1:8083`. La comprobación de publicación consulta el contenedor del laboratorio.
- Windows PowerShell quitó las comillas del nombre de red en la plantilla inicial de `docker inspect`. La evidencia ahora lee el mapa JSON de redes con `ConvertFrom-Json` y valida la IP antes de ejecutar `nc`. Al repetirla, el intento a la IP interna vigente agotó su tiempo de espera.
- PHP nativo de Windows avisó que una directiva del equipo bloqueó `php_ftp.dll`. Para verificar las extensiones y ejecutar las regresiones se usó PHP 8.3 en Docker.
- El límite inicial de NGINX devolvía HTTP 413 antes de que Laravel recibiera un formulario de 1,5 MiB. Tras configurar NGINX y PHP, un formulario con un archivo sintético de 20 MiB llegó al control de autenticación de Laravel y recibió HTTP 401. NGINX rechazó un archivo de 23 MiB con HTTP 413.
