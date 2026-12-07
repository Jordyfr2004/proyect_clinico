param(
    [string]$Imagen = 'is803-andres-backend:4.2',
    [string]$InstanciaEsperada
)

$ErrorActionPreference = 'Stop'
if (!$PSBoundParameters.ContainsKey('InstanciaEsperada')) {
    $InstanciaEsperada = (Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'instancia-esperada.txt')).Trim()
}
if (!$InstanciaEsperada) { throw 'Falta la instancia esperada del contrato HTTP' }
$contenedor = 'is803-andres-42-' + [Guid]::NewGuid().ToString('N').Substring(0, 10)
$bytes = [byte[]]::new(32)
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$env:APP_KEY = 'base64:' + [Convert]::ToBase64String($bytes)

$id = docker run --detach --rm --name $contenedor --publish '127.0.0.1::8000' `
    -e APP_KEY -e APP_ENV=local -e BACKEND_INSTANCE=andres-42-laboratorio `
    -e DB_CONNECTION=sqlite -e DB_DATABASE=/app/database/laboratorio.sqlite `
    -e SESSION_DRIVER=array -e CACHE_STORE=array -e QUEUE_CONNECTION=sync $Imagen
if ($LASTEXITCODE -ne 0) { throw 'Fallo el despliegue de laboratorio' }

try {
    $url = docker port $id '8000/tcp'
    if ($LASTEXITCODE -ne 0 -or $url -notmatch '^127\.0\.0\.1:\d+$') { throw 'Publicacion inesperada del puerto' }
    "Destino efimero: $contenedor, http://$url, imagen $Imagen"
    docker image inspect $Imagen --format '{{.Id}}'
    $respuesta = $null
    for ($intento = 0; $intento -lt 20; $intento++) {
        try {
            $respuesta = Invoke-WebRequest -UseBasicParsing -Uri "http://$url/api/health" -TimeoutSec 3
            break
        } catch { Start-Sleep -Milliseconds 300 }
    }
    if (!$respuesta) { throw 'El destino no respondio' }
    $datos = $respuesta.Content | ConvertFrom-Json
    "GET /api/health HTTP $($respuesta.StatusCode) $($respuesta.Content)"
    if ($respuesta.StatusCode -ne 200 -or $datos.estado -ne 'ok' -or $datos.servicios.base_datos.estado -ne 'ok' -or
        $datos.instancia -ne $InstanciaEsperada -or $respuesta.Headers['X-Backend-Instance'] -ne $InstanciaEsperada) {
        throw "Contrato de salud incorrecto. Instancia esperada $InstanciaEsperada y observada $($datos.instancia)"
    }
    'Contrato de salud aprobado en el contenedor desplegado.'
} finally {
    docker stop $id | Out-Null
}
