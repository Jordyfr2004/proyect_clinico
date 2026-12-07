# Evidencias · Práctica 4.4

**IS-803 · Trabajo individual.** Ejecución del 7 de diciembre de 2026, de 00:01:34 a 00:02:05 en Guayaquil (UTC−05:00). Se usaron Docker Engine 29.7.2, Docker Compose v5.5.1, NGINX 1.28.3, PHP 8.3.37, Laravel 12.69.2, PostgreSQL 17.12 y curl 8.22.0.

- [Solicitudes CSV](evidencias/practica-4.4/solicitudes.csv) contiene las 50 mediciones con instante, ruta, puerto, código HTTP, salida de curl, duración, instancia e identificadores enviados y recibidos.
- [Laravel JSONL](evidencias/practica-4.4/laravel.jsonl) contiene los 50 registros correspondientes. [NGINX JSONL](evidencias/practica-4.4/nginx.jsonl) contiene los 30 registros del balanceador. La unión se hace por `correlation_id`. Cada archivo conserva los tiempos y la zona horaria que usa su componente.
- [Validación de sintaxis](evidencias/practica-4.4/nginx-t.txt) y estados de Compose [inicial](evidencias/practica-4.4/01-operativo.txt), [PostgreSQL detenido](evidencias/practica-4.4/02-postgres-detenido.txt), [PostgreSQL restaurado](evidencias/practica-4.4/03-postgres-restaurado.txt), [api2 detenida](evidencias/practica-4.4/04-api2-detenida.txt) y [api2 restaurada](evidencias/practica-4.4/05-api2-restaurada.txt).

## Grupo 06 · Monitoreo y observabilidad

Se enviaron tres peticiones por endpoint y escenario al backend directo en `127.0.0.1:8001`. El script ejecutó `docker compose @cfg stop postgres` entre el escenario normal y el de caída. Ejecutó `docker compose @cfg start --wait --wait-timeout 60 postgres` antes de medir la recuperación.

| Estado | Endpoint | Respuestas HTTP | Tiempos curl en orden (ms) |
| --- | --- | --- | --- |
| PostgreSQL operativo | `/api/health` | 3/3 × 200 | 7.796 / 7.808 / 8.978 |
| PostgreSQL operativo | `/api/ready` | 3/3 × 200 | 19.904 / 28.397 / 16.225 |
| PostgreSQL detenido | `/api/health` | 3/3 × 200 | 8.187 / 10.562 / 9.986 |
| PostgreSQL detenido | `/api/ready` | 3/3 × 503 | 4014.565 / 4016.507 / 4015.906 |
| PostgreSQL restaurado | `/api/health` | 3/3 × 200 | 8.047 / 7.467 / 7.603 |
| PostgreSQL restaurado | `/api/ready` | 3/3 × 200 | 14.817 / 14.195 / 14.452 |

En la caída, Laravel respondió a las tres consultas de vida y devolvió `{"status":"unavailable"}` en las tres de disponibilidad. La solicitud `99873487-233e-4941-9978-f509b45f3d59` registró 503 en ambos lados, con 4014.565 ms en curl y 4006.679 ms de procesamiento en Laravel. Tras arrancar PostgreSQL y esperar el chequeo de Docker, las siguientes tres consultas a `/api/ready` devolvieron HTTP 200.

En el primer intento, los tres `/api/ready` de la caída agotaron el plazo de curl de 25 s (salida 28, sin código HTTP recibido). Dos terminaron con 503 en Laravel alrededor de los 32 s. La tercera terminó con 200 después del arranque de PostgreSQL, cuando curl ya había cerrado la conexión. Docker dejó de resolver el nombre del servicio detenido dentro del plazo del cliente. Se limitó el resolver de las réplicas a `timeout:1` y `attempts:1`. Al repetir la matriz, cada respuesta 503 llegó en unos 4 s. [Mediciones previas al ajuste](evidencias/practica-4.4/diagnostico-dns.csv)

**Acción y alertas propuestas.** Ante tres consultas de disponibilidad consecutivas con 503 o timeout, y vida todavía en 200, alertar sobre PostgreSQL y revisar su estado, resolución DNS y conexión desde Laravel. Restaurar PostgreSQL y confirmar la recuperación mediante tres sondas de disponibilidad consecutivas en 200. Si también cae `/api/health`, revisar primero el proceso y la red de la réplica. Los umbrales son propuestas para el laboratorio. No se configuró un monitor externo.

## Grupo 07 · Resiliencia y escalabilidad

`nginx -t` validó la sintaxis. Las consultas directas devolvieron HTTP 200 en `8001` (`instance_id=api-1`, 19.918 ms) y `8002` (`instance_id=api-2`, 18.130 ms). Se hicieron tres series de diez `GET /api/health` en `127.0.0.1:8080`. El script detuvo `api2` con `docker compose @cfg stop api2`, la restauró con `docker compose @cfg start --wait --wait-timeout 60 api2` y esperó 6 s antes de la última serie, con `fail_timeout=5s`.

| Estado | Respuestas HTTP | api-1 | api-2 | Mínimo / mediana / máximo curl (ms) |
| --- | --- | ---: | ---: | --- |
| Ambas réplicas | 10/10 × 200 | 5 | 5 | 8.077 / 8.458 / 14.631 |
| api2 detenida | 10/10 × 200 | 10 | 0 | 8.073 / 8.967 / 2012.905 |
| api2 restaurada | 10/10 × 200 | 6 | 4 | 8.068 / 8.861 / 18.879 |

La solicitud `3de87776-5594-452e-895a-e1d1ecf69192`, primera tras detener `api2`, registró `upstream_status="504, 200"`. El primer intento agotó el tiempo de conexión en 2.002 s y NGINX obtuvo HTTP 200 de `api-1` en 0.006 s. Curl recibió 200 en 2012.905 ms. La degradación observada fue el pico de latencia y pasar de dos réplicas a una. Se recibieron las 10 respuestas esperadas. Ambas réplicas volvieron a responder tras el arranque y la espera, con un reparto observado de 6/4.

**Acción y alertas propuestas.** Alertar si una réplica deja de recibir tráfico o si los registros del proxy muestran errores de upstream repetidos aunque el cliente reciba 200. Elevar la alerta si aparecen 502/504 finales o latencias altas sostenidas. Revisar la réplica detenida, verificar `/api/health` en su puerto directo y confirmar que vuelve a aparecer en el balanceador.

## Alcance y verificación

- Las muestras fueron secuenciales, locales y de tamaño reducido. Miden una caída controlada y la recuperación en un solo host. NGINX detecta fallos de transporte al recibir tráfico y resuelve las direcciones de los servicios por DNS. No consulta activamente `/api/ready` para elegir la réplica. PostgreSQL y NGINX siguen siendo puntos únicos de fallo, y la prueba no mide capacidad concurrente, fallos combinados ni pérdida del host.
- `SELECT 1` confirma que Laravel puede conectar y ejecutar una consulta. El chequeo no cubre la integridad del esquema, las escrituras clínicas ni la disponibilidad de FTP. Los tiempos de curl incluyen el trayecto completo, los de Laravel miden el procesamiento desde el middleware y los de NGINX registran el tiempo total del proxy y el de cada upstream.
- El reintento observado fue de un GET. Un POST enviado puede haber confirmado su efecto antes de que se pierda la respuesta. NGINX evita reenviarlo después del envío y un reintento del cliente aún puede repetir el efecto. No se ejecutaron escrituras ni se probó idempotencia.
- Las pruebas de Laravel `ResilienciaTest`, `CorsTest` y `PasswordRecoveryTest` aprobaron 34 casos y 293 aserciones. La segunda prueba observa la cabecera de correlación disponible para el navegador y la tercera sigue verificando el registro de errores del envío de correo junto con el nuevo canal HTTP. La suite completa en el mismo contenedor PHP 8.3 y con SQLite dio 137 aprobadas, 23 omitidas y 25 fallidas en la base 4.3. En 4.4 dio 138 aprobadas, 23 omitidas y los mismos 25 casos fallidos, comprobados por nombre.

## Comandos para las capturas

Ejecuta los bloques desde la raíz del worktree con Docker Desktop iniciado. Usa una ventana ancha en las capturas de tablas e identificadores.

### 1. Topología, puertos y sintaxis NGINX

```powershell
$cfg = @('--env-file', '.env.practica-4.4', '-f', 'compose.practica-4.4.yml')
docker compose @cfg ps -a
docker network ls --filter 'label=com.docker.compose.project=is803-practica44'
docker volume ls --filter 'label=com.docker.compose.project=is803-practica44'
docker compose @cfg exec -T nginx nginx -t
curl.exe --noproxy '*' -sS -i http://127.0.0.1:8001/api/health
curl.exe --noproxy '*' -sS -i http://127.0.0.1:8002/api/health
```

### 2. Resultados del grupo 06 y su correlación

```powershell
$e = 'evidencias/practica-4.4'
$r = Import-Csv "$e/solicitudes.csv"
$r | Where-Object escenario -like 'pg-*' |
    Format-Table escenario, numero, ruta, http, tiempo_ms, correlation_id -AutoSize
Get-Content "$e/02-postgres-detenido.txt", "$e/03-postgres-restaurado.txt"
$id = '99873487-233e-4941-9978-f509b45f3d59'
Get-Content "$e/laravel.jsonl" | Select-String -SimpleMatch $id
```

### 3. Resultados del grupo 07 y reintento transitorio

```powershell
$r | Where-Object escenario -like 'lb-*' |
    Format-Table escenario, numero, instancia, http, tiempo_ms -AutoSize
Get-Content "$e/04-api2-detenida.txt", "$e/05-api2-restaurada.txt"
$id = '3de87776-5594-452e-895a-e1d1ecf69192'
Get-Content "$e/nginx.jsonl", "$e/laravel.jsonl" | Select-String -SimpleMatch $id
```

### 4. Nueva ejecución para capturas en vivo

```powershell
$salida44 = 'evidencias/practica-4.4-local/' + (Get-Date -Format 'yyyyMMdd-HHmmss')
& .\infraestructura\practica-4.4\probar.ps1 -Salida $salida44
```

Si usas esta nueva ejecución para el informe, carga `solicitudes.csv` desde `$salida44` y selecciona los identificadores que te devuelva esa ejecución. Los tiempos y el reparto pueden variar. El código del script contiene los comandos de `curl.exe` y las transiciones de Compose utilizadas para producir los registros.
