# GCode Projects

Un espacio experimental para conversar con un arquitecto y seguir a sus delegados sin abandonar el objetivo principal. La vista web permite alternar proyectos, conservar borradores, abrir un hilo, responder preguntas de delegados gestionados y regresar al chat clásico.

Proyecto independiente basado en [T3 Code v0.1.18](https://github.com/pingdotgg/t3code/tree/54edf6af83e72fefa86c2977afdd762b9075101c). T3 Tools, Inc. no participa en su desarrollo, mantenimiento o distribución. Se conserva la [licencia MIT](LICENSE) del código de origen. Las marcas y los recursos gráficos pertenecen a sus respectivos titulares. Consulta las [condiciones de marca](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/TRADEMARK.md).

## Ejecutar el piloto web

Usa Git, Bash, Node 26.15.1 y pnpm 12.26.0. Trabaja con un repositorio Git de prueba que tenga por lo menos un commit. Evita credenciales, proyectos privados y permisos de producción. Los agentes locales se ejecutan con los permisos del usuario del sistema.

```sh
git clone https://github.com/gil-stack/gcode-projects.git
cd gcode-projects
node scripts/prepare.mjs
(cd work/t3code && pnpm install --frozen-lockfile)
bash scripts/dev.sh
```

El preparador descarga la etiqueta, verifica el commit `54edf6af83e72fefa86c2977afdd762b9075101c`, aplica [los cambios de integración](integration.patch) y copia [los módulos nuevos](src) en `work/t3code`. Si esa carpeta ya existe se detiene para proteger tus cambios. Es una copia de desarrollo independiente. El repositorio público solo contiene las modificaciones y las herramientas del piloto.

Abre el enlace local de emparejamiento que imprime el servidor en un perfil de navegador separado. Trátalo como una credencial. En la bienvenida elige **Start without an agent** para entrar sin conectar una cuenta. Agrega la carpeta de prueba desde el chat clásico. Abre **Proyectos → Nuevo proyecto** y elige una conversación raíz existente o inicia una con **Replay (dev)**. Si usas Replay, elige **devReplay · showcase** para ver una conversación grabada. Los escenarios grabados tienen respuestas predeterminadas. La delegación gestionada requiere un proveedor que invoque `delegate_task`.

El arranque fija puertos locales mediante un desplazamiento de 462, desactiva la copia inicial y guarda el estado en `work/t3code/.git/gcode-pilot/`. Usa directorios separados para Codex y Claude. No hay aislamiento del sistema operativo. Evita conectar cuentas reales durante las pruebas.

## Volver al chat clásico

Usa **Clásico** para cambiar de vista. Para desactivar la función en el servidor, detén el proceso con Ctrl+C y ejecuta `T3CODE_PROJECT_ARCHITECT=0 bash scripts/dev.sh`. Los datos del piloto permanecen en su directorio. Esto conserva los registros y no cancela trabajo externo. Comprueba los procesos antes de cerrar un proyecto.

## Verificar los cambios

Desde la raíz de este repositorio puedes ejecutar las pruebas de alcance e integración Git. Después de preparar la copia, registra en el índice los archivos del piloto para que el control detecte también los módulos nuevos.

```sh
node --test scripts/*.test.mjs
cd work/t3code
git add -- apps/server/src apps/web/src packages/contracts/src
pnpm exec vp run check:changed v0.1.18 --concurrency 1 --compact
pnpm exec vp run --filter @t3tools/web build
pnpm exec vp run --filter t3 build:bundle
```

Consulta [el estado y los límites del piloto](PILOT.md) y [el reglamento de código y diseño](AGENTS.md) antes de contribuir. Para reportar un problema incluye la revisión, reproducción y resultado esperado con datos sintéticos.
