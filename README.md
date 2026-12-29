# GCode Projects

Un espacio experimental para conversar con un arquitecto y seguir a sus delegados sin abandonar el objetivo principal. Cada proyecto inicia su propia conversación. La app de macOS incluye una barra lateral ajustable, ajustes, consumo de proveedores activos y una vista de dispositivos móviles. Esta rama reúne cambios en desarrollo.

Proyecto independiente basado en [T3 Code v0.1.18](https://github.com/pingdotgg/t3code/tree/54edf6af83e72fefa86c2977afdd762b9075101c). T3 Tools, Inc. no participa en su desarrollo, mantenimiento o distribución. Se conserva la [licencia MIT](LICENSE) del código de origen. Las marcas y los recursos gráficos pertenecen a sus respectivos titulares. Consulta las [condiciones de marca](https://github.com/pingdotgg/t3code/blob/54edf6af83e72fefa86c2977afdd762b9075101c/TRADEMARK.md).

## Ejecutar el piloto web

Usa Git, Bash, Node 26.15.1 y pnpm 12.26.0. Trabaja con un repositorio Git de prueba que tenga por lo menos un commit. Evita credenciales, proyectos privados y permisos de producción. Los agentes locales se ejecutan con los permisos del usuario del sistema.

```sh
git clone --branch next https://github.com/gil-stack/gcode-projects.git
cd gcode-projects
node scripts/prepare.mjs
(cd work/t3code && pnpm install --frozen-lockfile)
bash scripts/dev.sh
```

El preparador descarga la etiqueta, verifica el commit `54edf6af83e72fefa86c2977afdd762b9075101c`, aplica [los cambios de integración](integration.patch) y copia [los módulos nuevos](src) en `work/t3code`. Si esa carpeta ya existe se detiene para proteger tus cambios. Es una copia de desarrollo independiente. El repositorio público solo contiene las modificaciones y las herramientas del piloto.

Abre el enlace local de emparejamiento que imprime el servidor en un perfil de navegador separado. Trátalo como una credencial. En la bienvenida elige **Start without an agent** para entrar sin conectar una cuenta. Usa **Abrir carpeta** para agregar el repositorio de prueba. En **Nuevo proyecto** elige una carpeta existente o **Carpeta nueva**, escribe un nombre y selecciona el modelo del arquitecto. Los escenarios de Replay tienen respuestas predeterminadas. La delegación gestionada requiere un proveedor que invoque `delegate_task`.

El arranque fija puertos locales mediante un desplazamiento de 462, desactiva la copia inicial y guarda el estado en `work/t3code/.git/gcode-pilot/`. Usa directorios separados para Codex y Claude. No hay aislamiento del sistema operativo. Evita conectar cuentas reales durante las pruebas.

## Probar en macOS con Apple Silicon

Después de preparar la copia e instalar las dependencias, ejecuta desde la raíz del repositorio lo siguiente.

```sh
cd work/t3code
node scripts/build-desktop-artifact.ts --platform mac --arch arm64 --target dir --build-version 0.2.2
```

La aplicación usa su propio directorio en `~/Library/Application Support/GCode Projects`. Una compilación local comparte ese directorio con otras instalaciones de GCode Projects. Usa una cuenta de macOS de prueba para aislar tus datos. El botón **Móvil** abre los ajustes de dispositivos sin proyecto activo y la vista del dispositivo dentro de un proyecto. **Device hub** habilita la vista. **Agent device access** permite que nuevas sesiones de agentes controlen dispositivos y requiere una autorización separada.

## Verificar los cambios

Desde la raíz de este repositorio puedes ejecutar las pruebas de alcance e integración Git. Después de preparar la copia, registra en el índice los archivos del piloto para que el control detecte también los módulos nuevos.

```sh
node --test scripts/*.test.mjs
cd work/t3code
git add -- apps/desktop/src apps/server/src apps/web packages/contracts/src packages/client-runtime/src packages/shared/src scripts/build-desktop-artifact.ts
pnpm exec vp run check:changed v0.1.18 --concurrency 1 --compact
pnpm exec vp run --filter @t3tools/web build
pnpm exec vp run --filter t3 build:bundle
```

Consulta [el informe histórico del piloto web](PILOT.md) y [el reglamento de código y diseño](AGENTS.md) antes de contribuir. Para reportar un problema incluye la revisión, reproducción y resultado esperado con datos sintéticos.
