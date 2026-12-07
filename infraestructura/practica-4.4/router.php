<?php

// Equivalente al router de Artisan, sin imprimir las rutas de cada petición.
$public = getcwd();
$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '');

if ($uri !== '/' && is_file($public.$uri)) {
    return false;
}

require $public.'/index.php';
