# Práctica 4.1 · Aislamiento de instancias Laravel

Andrés García · IS-803 · ULEAM

```mermaid
flowchart LR
    H[Cliente en loopback] -->|18041| A[PHP Laravel A, puerto 8000]
    H -->|18042| B[PHP Laravel B, puerto 8000]
    A --> SA[(SQLite A)]
    B --> SB[(SQLite B)]
    I[Imagen del backend] -.-> A
    I -.-> B
```

El Dockerfile compila las extensiones de PostgreSQL y GD, conserva el cliente FTP y construye las dependencias de producción desde `composer.lock`. La etapa final usa `www-data`, prepara los directorios de Laravel y ejecuta el servidor PHP de laboratorio. Las dos instancias comparten la imagen y la red de Compose. Cada una tiene su proceso, su nombre, su puerto publicado y su capa escribible con una base SQLite propia. Detener y volver a iniciar un contenedor conserva esa capa. Recrearlo inicia una capa nueva.

| Variable | Uso |
| --- | --- |
| `APP_KEY` | Clave de laboratorio generada localmente antes del arranque |
| `ANDRES_PORT_A`, `ANDRES_PORT_B` | Puertos de loopback, con valores iniciales `18041` y `18042` |
| `BACKEND_INSTANCE` | Identificador que devuelve `/api/health` y la cabecera `X-Backend-Instance` |
| `DB_CONNECTION`, `DB_DATABASE` | SQLite dedicado dentro de cada contenedor. `select 1` comprueba la conexión |

## Ejecución y verificación

Desde la raíz del repositorio, en PowerShell con Docker Desktop y Compose activos:

```powershell
docker build --progress=plain -t is803-andres-backend:4.1 backend-api
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend-api/docs/4.1/verificar.ps1
```

El script genera una clave temporal si la variable está vacía, valida Compose, levanta los servicios y comprueba sus respuestas, variables y UID. Escribe una marca en SQLite A y verifica que B no la ve. Detiene A, comprueba que B sigue atendiendo, vuelve a arrancar A y comprueba que conserva su marca. El backend de esta práctica se verifica mediante el contrato de salud y la base de laboratorio. El esquema clínico completo se aprovisiona en PostgreSQL durante 4.3.

Para hacer la comprobación manual se puede abrir `http://127.0.0.1:18041/api/health` y `http://127.0.0.1:18042/api/health`. Para detener los servicios propios, ejecutar `docker stop is803-andres-41-api-a-1 is803-andres-41-api-b-1`. Volver a iniciarlos con `docker start` conserva la configuración y la capa de cada instancia. Si se vuelve a ejecutar `verificar.ps1` con una clave distinta, Compose puede recrear sus dos contenedores.

La primera construcción falló en la etapa de dependencias porque faltaba un extractor de paquetes para Composer. Se instaló `unzip` solo en esa etapa. [Fallo observado](evidencias/imagen-fallo.txt) · [Reconstrucción](evidencias/imagen.txt).

La primera prueba de continuidad alcanzó los dos servicios y comprobó el aislamiento SQLite. Falló al resolver un tipo de excepción en Windows PowerShell 5.1. La prueba ahora verifica el código de salida de `curl.exe` y el código HTTP `000` al detener A, y confirma HTTP `200` en B. [Primer ensayo de continuidad](evidencias/aislamiento-fallo.txt).

Para sustentar, mostrar la construcción, los dos contenedores saludables, sus cabeceras e identificadores, la marca visible solo en A y la respuesta de B con A detenida. Registrar los resultados de la recuperación en esa misma ejecución. [Aislamiento, detención y recuperación](evidencias/aislamiento.txt).
