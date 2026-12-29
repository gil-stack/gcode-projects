# Estado del piloto web

La función se habilita con `T3CODE_PROJECT_ARCHITECT=1` en el servidor de desarrollo. El cliente requiere que el servidor anuncie la capacidad. Si se apaga, se ofrece el chat clásico. Este piloto usa un solo entorno y un repositorio de prueba. Evita ejecutar el servidor dentro de un directorio de metadatos Git. Al mover una copia de desarrollo, los registros guardados pueden conservar rutas anteriores.

## Qué se comprobó

| Área | Resultado y alcance |
| --- | --- |
| Base | Se preparó una copia nueva de la etiqueta fijada. El árbol Git del código reconstruido coincide con el del piloto, `b92618339af00e515d5473f07dd00d607c82d6d9`. |
| Navegación | Se abrió una conversación existente y se crearon otros objetivos en Chrome. Se alternaron borradores, detalle, contexto, fijado, búsqueda, archivo, perfil, pausa, recarga y regreso al chat clásico. Se revisaron 1440, 1024 y 390 px. |
| Delegación | Un proveedor ACP de prueba invocó dos veces la misma solicitud MCP con la misma clave. Se registró un delegado gestionado en su propia copia Git. Se contestó una pregunta desde el detalle y se recuperó el resultado. Los mensajes y la tarea CSV fueron sintéticos. |
| Selección | Pruebas de catálogo para Codex y Claude, perfiles, opciones de esfuerzo, incompatibilidades y modos acelerados. El arquitecto propone un modelo de su misma instancia. El servidor valida la propuesta y elige el esfuerzo disponible según perfil y riesgo. |
| Autoridad | El cliente de solo lectura no permitió crear, pausar ni cambiar la prioridad. El detalle de los subagentes nativos fue de consulta. Se probaron pausa y detención del proyecto desde la interfaz. |
| Integración Git | Una prueba en un repositorio temporal generó una candidata con dos cambios, preservó un borrador local y rechazó archivos comunes y bases incorrectas. La herramienta se ejecuta por separado. |
| Recuperación | Se restauró una copia de la base sintética. La integridad de SQLite, el recuento de 16 hilos y el contenido de los registros de subagentes coincidieron. |
| Controles | Pasaron los nueve controles de archivos modificados, incluidas pruebas en 14 archivos, y las compilaciones de web y servidor. Quedan fuera la suite global y la distribución de escritorio. |

En una prueba exploratoria en Chrome local para macOS, con cinco hilos sintéticos en caché y movimiento reducido, se abrieron 1,000 veces los detalles desde la lista. El tiempo desde el clic programático hasta el primer cuadro con texto y dimensiones visibles fue de 16.6 ms en p50, 18.4 ms en p95 y 19.3 ms en p99. Esta medición no cubre 100 hilos, carga inicial, tiempos de agentes ni el tiempo hasta aceptar un resultado.

## Qué falta para ampliar el piloto

- Probar las cuentas y cuotas reales con autorización. Falta comparar las selecciones solicitadas, aplicadas y reportadas por cada proveedor. La política actual admite un modelo explícito y ajusta opciones. Quedan pendientes el cambio automático entre proveedores, la fijación manual por tarea y los topes de gasto.
- Añadir revisiones del plan, invalidación de evidencias y dependencias. Actualmente se reutilizan el historial, las etiquetas y los registros de delegación. Falta conectar la revisión de la candidata Git con la aprobación del proyecto.
- Ensayar cortes en cada etapa, decisiones simultáneas, cancelaciones tardías y terminación de procesos externos. El máximo de tres corresponde a delegados gestionados en un entorno. Los subagentes del proveedor quedan fuera del contador. Un worktree separa archivos y comparte metadatos Git. No es una frontera de seguridad.
- Medir con 100 hilos y comparar las tres configuraciones con presupuesto aprobado. Verificar el caso CSV con datos generados, restricciones de acceso y un revisor independiente.
- Antes de distribuir se necesitan identidad propia, canal de actualización separado, pruebas de instalación en paralelo y restauración de la aplicación. No se incluye un instalador.

## Controles para el integrador

Ejecuta los scripts desde la raíz de la copia del trabajador, llamándolos desde una copia confiable de GCode Projects. El primer comando recibe el SHA completo de la base y una lista exacta de archivos autorizados.

```sh
node "$GCODE/scripts/check-scope.mjs" "$BASE" ruta/permitida.ts ruta/permitida.test.ts
node "$GCODE/scripts/candidate.mjs" "$BASE" "$LEFT" "$RIGHT"
```

El control de alcance revisa cambios versionados y archivos nuevos sin ignorar. Detecta supresiones y patrones de riesgo en líneas añadidas. Complementa la revisión del diff. Mantén las credenciales fuera del repositorio.

La segunda orden requiere Git con `merge-tree --write-tree`, una identidad local de Git y dos commits independientes. Crea una rama local `gcode/candidate/…` sin cambiar la rama activa. Revisa en una copia separada el SHA devuelto. Cualquier cambio posterior exige revisar de nuevo. Ninguna de las dos órdenes publica código.
