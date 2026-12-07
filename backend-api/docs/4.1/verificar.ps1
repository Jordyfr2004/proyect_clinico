$ErrorActionPreference = 'Stop'
$repositorio = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$archivo = Join-Path $repositorio 'compose.4.1.yml'
$puertoA = if ($env:ANDRES_PORT_A) { [int]$env:ANDRES_PORT_A } else { 18041 }
$puertoB = if ($env:ANDRES_PORT_B) { [int]$env:ANDRES_PORT_B } else { 18042 }

function Invoke-Compose {
    docker compose -f $archivo @args
    if ($LASTEXITCODE -ne 0) { throw "Compose fallo en $($args[0])" }
}

function Test-Instancia([int]$Puerto, [string]$Instancia) {
    $respuesta = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Puerto/api/health" -TimeoutSec 5
    $datos = $respuesta.Content | ConvertFrom-Json
    if ($respuesta.StatusCode -ne 200 -or $datos.instancia -ne $Instancia -or
        $datos.estado -ne 'ok' -or $datos.servicios.base_datos.estado -ne 'ok' -or
        $respuesta.Headers['X-Backend-Instance'] -ne $Instancia) { throw "Health incorrecto en $Puerto" }
    "HTTP $($respuesta.StatusCode) 127.0.0.1:$Puerto $($respuesta.Content)"
}

if (!$env:APP_KEY) {
    $bytes = [byte[]]::new(32)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $env:APP_KEY = 'base64:' + [Convert]::ToBase64String($bytes)
}

Invoke-Compose config --quiet
Invoke-Compose up --no-build -d --wait --wait-timeout 90
Invoke-Compose ps
Test-Instancia $puertoA 'andres-41-a'
Test-Instancia $puertoB 'andres-41-b'

foreach ($servicio in @('api-a', 'api-b')) {
    $uid = Invoke-Compose exec -T $servicio id -u
    if ($uid -eq '0') { throw "El servicio $servicio corre como root" }
    "$servicio UID $uid"
    Invoke-Compose exec -T $servicio printenv BACKEND_INSTANCE DB_CONNECTION DB_DATABASE
}

$marca = [Guid]::NewGuid().ToString('N')
$guardar = @"
<?php
`$db = new PDO('sqlite:'.getenv('DB_DATABASE'));
`$db->exec('CREATE TABLE IF NOT EXISTS marcas_aislamiento (id TEXT PRIMARY KEY)');
`$db->exec("INSERT INTO marcas_aislamiento VALUES ('$marca')");
"@
$buscar = @"
<?php
`$db = new PDO('sqlite:'.getenv('DB_DATABASE'));
`$tabla = `$db->query("SELECT count(*) FROM sqlite_master WHERE name = 'marcas_aislamiento'")->fetchColumn();
echo `$tabla ? `$db->query("SELECT count(*) FROM marcas_aislamiento WHERE id = '$marca'")->fetchColumn() : 0;
"@

$guardar | docker compose -f $archivo exec -T api-a php
if ($LASTEXITCODE -ne 0) { throw 'Fallo al escribir en SQLite A' }
$filaA = $buscar | docker compose -f $archivo exec -T api-a php
if ($LASTEXITCODE -ne 0 -or $filaA -ne '1') { throw 'La marca no aparece en A' }
$filaB = $buscar | docker compose -f $archivo exec -T api-b php
if ($LASTEXITCODE -ne 0 -or $filaB -ne '0') { throw 'La marca de A fue visible en B' }
"Marca SQLite $marca en A=$filaA, B=$filaB"

Invoke-Compose stop api-a
try {
    $codigo = curl.exe --silent --output NUL --write-out '%{http_code}' --max-time 4 "http://127.0.0.1:$puertoA/api/health"
    $salida = $LASTEXITCODE
    if ($codigo -ne '000' -or $salida -notin @(7, 28, 52, 56)) { throw "Resultado inesperado en A: HTTP $codigo, curl $salida" }
    "A detenida, sin respuesta HTTP. curl=$salida"
    Test-Instancia $puertoB 'andres-41-b'
} finally {
    Invoke-Compose start --wait --wait-timeout 90 api-a
}

Test-Instancia $puertoA 'andres-41-a'
$durable = $buscar | docker compose -f $archivo exec -T api-a php
if ($LASTEXITCODE -ne 0 -or $durable -ne '1') { throw 'A perdio su marca al reiniciar el proceso' }
"Marca SQLite $marca en A tras la recuperacion: $durable"
