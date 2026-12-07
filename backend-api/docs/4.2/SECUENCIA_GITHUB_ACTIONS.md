# Demostración preparada para GitHub Actions

Tres revisiones consecutivas de `practica-4-2-automatizacion-andres` permiten demostrar el flujo en el mismo repositorio y con el mismo nombre de rama. El archivo `instancia-esperada.txt` parametriza la comprobación de `GET /api/health`. La imagen y el código HTTP permanecen iguales durante el error deliberado. La prueba falla al comparar la identidad real del contenedor con la esperada.

| Orden | Revisión Git | Resultado local observado | Resultado hospedado a verificar |
| --- | --- | --- | --- |
| 1 | `0ffbe28614ff4eb88dfa4352be1d79f8a0c9a03f` | Composer, 147 archivos PHP, PHPUnit, imagen y contrato de salud aprobados | `success` en el `headSha` correspondiente |
| 2 | `e6454a8ada98c9af99ca7e7089a45b4e05875866` | `GET /api/health` devuelve `200`, el job falla porque recibe `andres-42-laboratorio` y se espera una identidad deliberadamente distinta | `failure` en la prueba de salud |
| 3 | Commit definitivo indicado en `AUDITORIA_FINAL.md` | Se restablece la identidad esperada y el mismo despliegue aprueba el contrato | `success` posterior a la corrección |

## Publicación después de la autorización

1. Revisar `git status`, la rama, los tres commits, la cuenta efectiva con `gh api user --jq .login` y los permisos de `andriw4452R`. Si todavía está activa otra cuenta, el cambio requiere autorización específica.
2. Publicar un SHA por vez a la misma rama, de forma ascendente y sin forzar. Esperar que el run del SHA publicado concluya antes de enviar el siguiente. Un solo push de los tres commits enviaría como evento el último estado y no demuestra la secuencia.

```powershell
$rama = 'practica-4-2-automatizacion-andres'
$exito = '0ffbe28614ff4eb88dfa4352be1d79f8a0c9a03f'
$fallo = 'e6454a8ada98c9af99ca7e7089a45b4e05875866'
$corregido = git rev-parse $rama

# Ejecutar por separado, esperando el run de cada SHA antes del siguiente push.
git push origin "${exito}:refs/heads/$rama"
git push origin "${fallo}:refs/heads/$rama"
git push origin "${corregido}:refs/heads/$rama"
```

3. Consultar `gh run list --branch $rama --event push --json databaseId,headSha,status,conclusion,url`. Usar `gh run watch ID --exit-status` y confirmar la conclusión prevista. Guardar la URL, el SHA y el resultado. En el segundo run, abrir los logs del paso de health y conservar la causa del fallo.
4. Si se autoriza crear un PR de esa rama hacia `master`, comprobar el evento `pull_request` sin fusionar. El disparador principal de esta demostración es `push`. [Eventos de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).

Evidencias locales de la secuencia. [Validación](evidencias/auditoria-validacion.txt) · [Workflow](evidencias/auditoria-actionlint.txt) · [Éxito](evidencias/auditoria-run-1.txt) · [Fallo](evidencias/auditoria-run-2.txt) · [Corrección](evidencias/auditoria-run-3.txt).
