# Práctica 4.2 · Integración y despliegue de laboratorio

Andrés García · IS-803 · ULEAM

```mermaid
flowchart LR
    A[Rama individual] --> B[Composer y sintaxis PHP]
    B --> C[PHPUnit]
    C --> D[Construcción Docker]
    D --> E[Contenedor de prueba]
    E --> F[Contrato HTTP y evidencias]
```

El workflow traza tres resultados. **Integración continua** comprueba Composer, el lock, la plataforma, sintaxis PHP y la suite de Laravel. **Entrega** construye la imagen de runtime coherente con la práctica 4.1. **Despliegue de laboratorio** ejecuta esa imagen en un contenedor efímero con un puerto local asignado por Docker y comprueba código, base de datos, JSON e identidad del backend. Un despliegue continuo a un entorno permanente requeriría un destino y sus permisos. Para esta práctica el destino probado es un contenedor de laboratorio.

GitHub Actions usa los mismos scripts de validación y despliegue. El workflow escucha `push` de la rama individual y `pull_request` de esa rama hacia `master`. El job instala Composer 2 en Ubuntu y conserva el informe JUnit y la salida HTTP cuando se generan. Las evidencias de esta carpeta corresponden a la ejecución local. La ejecución hospedada requiere autorización de publicación. [Secuencia de demostración preparada](SECUENCIA_GITHUB_ACTIONS.md).

## Reproducir en local

Desde la raíz, con PHP 8.4, GD, `pdo_sqlite`, Composer y Docker:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend-api/docs/4.2/validar.ps1
docker build --progress=plain -t is803-andres-backend:4.2 backend-api
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend-api/docs/4.2/desplegar.ps1 -InstanciaEsperada control-invalido
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend-api/docs/4.2/desplegar.ps1
```

El tercer comando devuelve un error deliberado, porque la instancia esperada difiere de la que responde. El cuarto despliega la misma imagen con el nombre esperado y aprueba el contrato. Cada ensayo detiene y retira su contenedor temporal. La imagen queda disponible para inspección. [Fallo controlado](evidencias/fallo-controlado.txt) · [Despliegue corregido](evidencias/despliegue.txt).

## Resultados

- El linter aprobó la definición de GitHub Actions. La sintaxis de 147 archivos PHP, el lock y las extensiones de plataforma se validaron. Composer conserva la advertencia por la versión exacta de Flysystem FTP en el manifiesto grupal. [Actionlint](evidencias/actionlint.txt) · [Validación local y suite](evidencias/validacion.txt).
- La línea base con GD habilitado tenía 12 errores y 9 fallos de aserciones. Se completaron los esquemas de prueba con migraciones grupales faltantes y se fijó el reloj en los casos de solapamiento. La validación de archivos cubre el tipo permitido `caso_clinico` y sigue rechazando un tipo fuera del contrato actual. Se conservaron los casos de propiedad de archivos y las comprobaciones de acceso. La suite resultante registra 162 pruebas aprobadas, 23 omitidas por PostgreSQL y 1171 aserciones. [Línea base](evidencias/base.txt) · [Resultado intermedio](evidencias/fixtures.txt).
- La construcción local produjo una imagen que respondió HTTP `200` en el destino efímero. El artefacto de prueba local se escribe en `backend-api/storage/logs/andres-42-junit.xml`. [Construcción](evidencias/imagen.txt).

Para sustentar, guardar una captura de la definición del workflow, del resultado de PHPUnit y de las dos ejecuciones del contrato HTTP. Cuando se autorice la publicación, usar los enlaces de los runs reales como evidencia de GitHub Actions.
