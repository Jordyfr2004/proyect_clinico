$ErrorActionPreference = 'Stop'
Push-Location (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
try {
    $env:APP_ENV = 'testing'
    $env:DB_CONNECTION = 'sqlite'
    $env:DB_DATABASE = ':memory:'
    $env:APP_KEY = 'base64:' + [Convert]::ToBase64String([byte[]]::new(32))
    if (!(Test-Path -LiteralPath '.env')) { New-Item -ItemType File -Path '.env' | Out-Null }

    composer validate --no-check-publish --no-ansi
    if ($LASTEXITCODE -ne 0) { throw 'Manifest o lock de Composer no validos' }
    composer install --prefer-dist --no-interaction --no-progress --no-ansi
    if ($LASTEXITCODE -ne 0) { throw 'Fallo al instalar dependencias' }
    composer check-platform-reqs --no-ansi
    if ($LASTEXITCODE -ne 0) { throw 'Faltan requisitos de plataforma' }

    $archivos = @(git ls-files -- '*.php' | Where-Object { $_ -match '^(app|bootstrap|config|database|routes|tests)/' })
    if (!$archivos) { throw 'No hay archivos PHP para revisar' }
    foreach ($archivo in $archivos) {
        $salida = php -l $archivo
        if ($LASTEXITCODE -ne 0) { throw "$archivo $salida" }
    }
    "Sintaxis PHP aprobada en $($archivos.Count) archivos"

    $phpOpciones = @()
    if ('gd' -notin (php -m)) { $phpOpciones = @('-d', 'extension=gd') }
    php @phpOpciones vendor/bin/phpunit --colors=never --log-junit storage/logs/andres-42-junit.xml
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la suite PHPUnit' }
} finally {
    Pop-Location
}
