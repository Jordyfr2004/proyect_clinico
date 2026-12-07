param(
    [Parameter(Mandatory = $true)]
    [string]$Salida
)

$ErrorActionPreference = 'Stop'
$cfg = @('--env-file', '.env.practica-4.4', '-f', 'compose.practica-4.4.yml')
$cultura = [System.Globalization.CultureInfo]::InvariantCulture
$filas = [System.Collections.Generic.List[object]]::new()

function Invoke-Compose44 {
    & docker compose @cfg @args
    if ($LASTEXITCODE -ne 0) { throw "Fallo de Compose ($LASTEXITCODE): $args" }
}

function Save-Estado {
    param([string]$Nombre)
    Invoke-Compose44 ps -a | Set-Content -LiteralPath (Join-Path $Salida "$Nombre.txt") -Encoding utf8
}

function Invoke-Sonda {
    param([string]$Escenario, [int]$Numero, [int]$Puerto, [string]$Ruta, [int]$Esperado)
    $enviado = [guid]::NewGuid().ToString()
    $instante = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(-5)).ToString('o')
    $opciones = @(
        '--noproxy', '*', '--silent', '--max-time', '25', '--connect-timeout', '3'
        '--header', 'Accept: application/json', '--header', "X-Correlation-ID: $enviado"
        '--dump-header', $cabeceras, '--output', $cuerpo, '--write-out', '%{http_code}|%{time_total}'
        "http://127.0.0.1:$Puerto$Ruta"
    )
    Clear-Content -LiteralPath $cabeceras, $cuerpo
    $datos = & curl.exe @opciones
    $salidaCurl = $LASTEXITCODE
    $codigo, $segundos = $datos -split '\|', 2
    $encabezados = @(Get-Content -LiteralPath $cabeceras)
    $recibido = ($encabezados -match '^X-Correlation-ID:' -replace '^X-Correlation-ID:\s*', '') -join ','
    $instancia = ($encabezados -match '^X-Backend-Instance:' -replace '^X-Backend-Instance:\s*', '') -join ','
    $contenido = Get-Content -LiteralPath $cuerpo -Raw
    $json = $null
    if ($contenido -and $contenido.TrimStart().StartsWith('{')) {
        try {
            $json = ConvertFrom-Json -InputObject $contenido
        } catch {
            $json = $null
        }
    }
    $ms = [double]::Parse($segundos, $cultura) * 1000

    $filas.Add([pscustomobject][ordered]@{
        escenario = $Escenario
        numero = $Numero
        instante_ec = $instante
        puerto = $Puerto
        ruta = $Ruta
        http = [int]$codigo
        esperado = $Esperado
        curl_exit = $salidaCurl
        tiempo_ms = $ms.ToString('F3', $cultura)
        instancia = $instancia
        instance_id_json = $json.instance_id
        estado_json = $json.status
        correlation_id = $enviado
        correlation_id_respuesta = $recibido
    })
}

function Invoke-Grupo06 {
    param([string]$Escenario, [int]$EsperadoReady)
    foreach ($i in 1..3) {
        Invoke-Sonda $Escenario $i 8001 '/api/health' 200
        Invoke-Sonda $Escenario $i 8001 '/api/ready' $EsperadoReady
    }
}

function Invoke-Grupo07 {
    param([string]$Escenario)
    foreach ($i in 1..10) {
        Invoke-Sonda $Escenario $i 8080 '/api/health' 200
    }
}

if (Test-Path -LiteralPath $Salida) { throw "Usa una nueva carpeta de salida: $Salida" }
New-Item -ItemType Directory -Path $Salida -Force | Out-Null
$Salida = (Resolve-Path -LiteralPath $Salida).Path
$comienzo = [DateTimeOffset]::UtcNow.ToString('o')
$cabeceras = [System.IO.Path]::GetTempFileName()
$cuerpo = [System.IO.Path]::GetTempFileName()
try {
    Invoke-Compose44 exec -T nginx sh -c 'nginx -t 2>&1' |
        Set-Content -LiteralPath (Join-Path $Salida 'nginx-t.txt') -Encoding utf8
    Save-Estado '01-operativo'
    Invoke-Sonda 'directo' 1 8001 '/api/health' 200
    Invoke-Sonda 'directo' 2 8002 '/api/health' 200

    Invoke-Grupo06 'pg-normal' 200
    try {
        Invoke-Compose44 stop postgres
        Save-Estado '02-postgres-detenido'
        Invoke-Grupo06 'pg-detenido' 503
    } finally {
        Invoke-Compose44 start --wait --wait-timeout 60 postgres
    }
    Save-Estado '03-postgres-restaurado'
    Invoke-Grupo06 'pg-restaurado' 200

    Invoke-Grupo07 'lb-normal'
    try {
        Invoke-Compose44 stop api2
        Invoke-Grupo07 'lb-api2-detenida'
        Save-Estado '04-api2-detenida'
    } finally {
        Invoke-Compose44 start --wait --wait-timeout 60 api2
    }
    # fail_timeout es de 5 s y NGINX renueva la resolucion DNS cada 2 s.
    Start-Sleep -Seconds 6
    Save-Estado '05-api2-restaurada'
    Invoke-Grupo07 'lb-api2-restaurada'
} finally {
    Remove-Item -LiteralPath $cabeceras, $cuerpo
    $filas | Export-Csv -LiteralPath (Join-Path $Salida 'solicitudes.csv') -NoTypeInformation -Encoding utf8
}

$ids = @{}
foreach ($fila in $filas) {
    $ids[$fila.correlation_id] = $fila
}

$laravel = @{}
$nginx = @{}
$registros = Invoke-Compose44 logs --since $comienzo --no-log-prefix --no-color api1 api2 nginx
foreach ($linea in $registros) {
    $linea = $linea.TrimStart()
    if ($linea.StartsWith('{"message":"http_request"')) {
        $id = (ConvertFrom-Json -InputObject $linea).context.correlation_id
        if ($ids.ContainsKey($id)) { $laravel[$id] = $linea }
    }
    if ($linea.StartsWith('{"event":"proxy_request"')) {
        $id = (ConvertFrom-Json -InputObject $linea).correlation_id
        if ($ids.ContainsKey($id)) { $nginx[$id] = $linea }
    }
}
$utf8 = [System.Text.UTF8Encoding]::new($false)
foreach ($fuente in @(@{ Archivo = 'laravel.jsonl'; Logs = $laravel }, @{ Archivo = 'nginx.jsonl'; Logs = $nginx })) {
    $lineas = @($filas | ForEach-Object {
        if ($fuente.Logs.ContainsKey($_.correlation_id)) { $fuente.Logs[$_.correlation_id] }
    })
    [System.IO.File]::WriteAllLines((Join-Path $Salida $fuente.Archivo), [string[]]$lineas, $utf8)
}

$filas | Group-Object escenario, ruta | Select-Object Count, Name |
    Format-Table -AutoSize
$fallos = @($filas | Where-Object {
    $_.http -ne $_.esperado -or $_.curl_exit -ne 0 -or
    $_.correlation_id_respuesta -ne $_.correlation_id -or
    !$laravel.ContainsKey($_.correlation_id) -or
    ($_.puerto -eq 8080 -and !$nginx.ContainsKey($_.correlation_id)) -or
    ($_.ruta -eq '/api/health' -and ($_.estado_json -ne 'ok' -or $_.instance_id_json -ne $_.instancia)) -or
    ($_.ruta -eq '/api/ready' -and $_.http -eq 200 -and $_.estado_json -ne 'ready') -or
    ($_.ruta -eq '/api/ready' -and $_.http -eq 503 -and $_.estado_json -ne 'unavailable')
})
if ($filas.Count -ne 50 -or $fallos.Count -gt 0) {
    throw "Muestras: $($filas.Count). Filas con HTTP, cuerpo, correlacion o logs inesperados: $($fallos.Count)"
}
if ($filas[0].instancia -ne 'api-1' -or $filas[1].instancia -ne 'api-2') {
    throw 'Las instancias directas no coinciden con los puertos esperados'
}
foreach ($escenario in 'lb-normal', 'lb-api2-detenida', 'lb-api2-restaurada') {
    $instancias = @($filas | Where-Object escenario -eq $escenario | ForEach-Object instancia | Sort-Object -Unique)
    $esperadas = if ($escenario -eq 'lb-api2-detenida') { 'api-1' } else { 'api-1,api-2' }
    if (($instancias -join ',') -ne $esperadas) {
        throw "Instancias inesperadas en $escenario : $instancias"
    }
}
Write-Host "Validacion completa: $($filas.Count) peticiones, $($laravel.Count) logs Laravel y $($nginx.Count) logs NGINX."
