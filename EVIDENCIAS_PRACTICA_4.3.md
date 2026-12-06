# Evidencias de la práctica 4.3 · IS-803

Abre PowerShell en la raíz del árbol de trabajo de `practica-4-3-aprovisionamiento`. Con Docker Desktop en modo Linux y los cinco servicios levantados, ejecuta los bloques en orden en la misma terminal. Para arrancar desde cero, sigue [el README de la práctica](README-practica-4.3.md#levantar-y-detener-el-entorno).

## 1. Arquitectura y configuración de los cinco servicios

Captura el diagrama del README y la salida de estos comandos. Los filtros de Compose e `inspect` muestran servicios, imágenes, redes e IP sin imprimir variables privadas.

```powershell
$cfg = @('--env-file', '.env.practica-4.3', '-f', 'compose.practica-4.3.yml')
git branch --show-current
docker compose version
docker compose @cfg config --quiet
docker compose @cfg config --services
docker compose @cfg config --images
docker network inspect is803-practica43_acceso is803-practica43_aplicacion is803-practica43_datos --format '{{.Name}} interna={{.Internal}} {{range .IPAM.Config}}subred={{.Subnet}} {{end}}{{range .Containers}}{{.Name}}={{.IPv4Address}} {{end}}'
```

## 2. Cinco contenedores en ejecución

```powershell
docker compose @cfg ps -a --format 'table {{.Name}}\t{{.Service}}\t{{.Status}}\t{{.Ports}}'
```

## 3. Configuración del proxy NGINX

```powershell
docker compose @cfg exec -T proxy cat /etc/nginx/conf.d/default.conf
```

## 4. Comunicación directa entre NGINX y Laravel

```powershell
docker compose @cfg exec -T proxy wget -Y off -S -T 5 -O - http://backend:8000/api/health
```

## 5. Validación mediante `nginx -t`

```powershell
docker compose @cfg exec -T proxy nginx -t
```

## 6. Recarga de NGINX

```powershell
docker compose @cfg exec -T proxy nginx -s reload
if ($LASTEXITCODE -ne 0) { throw 'Falló la recarga de NGINX' }
docker compose @cfg logs --no-color --since 2m proxy | Select-String 'SIGHUP|reconfiguring' | Select-Object -Last 2
```

## 7. Consulta desde el cliente por el proxy

La primera salida muestra el HTTP 200 tras la recarga. En la línea de log, `request_id` y `upstream_request_id` deben coincidir. Laravel devuelve el identificador que recibió de NGINX.

```powershell
docker compose @cfg exec -T cliente wget -Y off -S -T 5 -O - http://proxy:8080/api/health
$clientId = docker compose @cfg ps -q cliente
$clientNetworks = docker inspect --format '{{json .NetworkSettings.Networks}}' $clientId | ConvertFrom-Json
$clientIp = [regex]::Escape($clientNetworks.'is803-practica43_acceso'.IPAddress)
docker compose @cfg logs --no-color --tail 30 proxy | Select-String " $clientIp .*GET /api/health.*status=200" | Select-Object -Last 1
```

## 8. Consulta desde el anfitrión

```powershell
$proxyAddress = docker compose @cfg port proxy 8080
$proxyUrl = "http://$proxyAddress/api/health"
curl.exe --noproxy '*' --max-time 10 --silent --show-error --fail-with-body -i $proxyUrl
```

## 9. Conexión permitida de Laravel a PostgreSQL

Laravel carga su configuración real y ejecuta `SELECT 1` por PDO. La salida muestra el controlador, el valor devuelto y la dirección del servidor.

```powershell
docker compose @cfg exec -T backend php -m | Select-String '^(ftp|pdo_pgsql)$'
@'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$db = $app->make('db')->connection();
$result = $db->selectOne('SELECT 1 AS resultado, inet_server_addr() AS ip, inet_server_port() AS puerto');
printf("controlador=%s resultado=%s servidor=%s:%s\n", $db->getDriverName(), $result->resultado, $result->ip, $result->puerto);
'@ | docker compose @cfg exec -T backend php
```

## 10. Conexión bloqueada del cliente a PostgreSQL

La prueba TCP usa la IP privada vigente, desactiva DNS y tiene un límite externo de cinco segundos. La conexión debe fallar.

```powershell
$pgId = docker compose @cfg ps -q postgres
$pgNetworks = docker inspect --format '{{json .NetworkSettings.Networks}}' $pgId | ConvertFrom-Json
$pgIp = [string]$pgNetworks.'is803-practica43_datos'.IPAddress
if ($pgIp -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { throw 'No se obtuvo la IP privada de PostgreSQL' }
"Destino TCP desde cliente = ${pgIp}:5432"
docker compose @cfg exec -T cliente timeout 5 nc -n -v -z -w 3 $pgIp 5432
$tcpExit = $LASTEXITCODE
if ($tcpExit -notin @(1, 124, 143)) { throw "Resultado TCP inesperado: $tcpExit" }
"Acceso TCP bloqueado (codigo=$tcpExit)"
```

## 11. Puertos publicados

`docker port` enumera las publicaciones de cada contenedor. PostgreSQL debe quedar sin asignación y NGINX debe mostrar `8080/tcp -> 127.0.0.1:8083` con el puerto predeterminado. La última línea consulta solo el mapa de puertos del contenedor PostgreSQL.

```powershell
foreach ($service in @('cliente', 'proxy', 'backend', 'postgres', 'archivos')) {
    $container = docker compose @cfg ps -q $service
    $ports = docker port $container
    if ($LASTEXITCODE -ne 0) { throw "No se pudieron consultar los puertos de $service" }
    if ($ports) { "$service = $ports" } else { "$service = sin puertos publicados" }
}
docker inspect --format '{{json .NetworkSettings.Ports}}' $pgId
```

## 12. Lectura desde Laravel en el servidor de archivos

`Storage::disk('ftp')->get()` usa las credenciales cargadas en Laravel y muestra únicamente los bytes del archivo de prueba.

```powershell
@'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$content = $app->make('filesystem')->disk('ftp')->get('prueba_servidor.txt');
if ($content === null || !str_contains($content, 'Servidor FTP operativo correctamente.')) {
    fwrite(STDERR, "No se pudo leer el archivo FTP esperado.\n");
    exit(1);
}
echo $content, PHP_EOL;
'@ | docker compose @cfg exec -T backend php
```
