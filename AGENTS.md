# Reglamento de ingeniería y diseño

Aplica a todas las personas y agentes que contribuyan a GCode Projects, incluidos los hilos de OpenCode. El integrador responde por cada línea que acepta.

## Antes de editar

1. Escribe el objetivo observable, criterios de aceptación, archivos permitidos, recursos exclusivos y pruebas que detectarían una regresión. Registra el SHA base y comprueba remoto, rama y cambios previos.
2. Usa una copia Git por escritor. Coordina contratos y migraciones antes de dividir el trabajo. Máximo tres trabajadores por entorno. Solo el integrador modifica la candidata.
3. Trabaja con datos sintéticos y puertos propios. Mantén aisladas la instalación, las cuentas y las bases habituales. No publiques datos privados, trazas crudas, prompts, certificados o tokens. Ningún trabajador puede delegar, publicar, modificar permisos ni desplegar.

## Código

- Conserva los contratos y componentes de la base fijada. Comprueba símbolos, tipos y rutas reales antes de crear una abstracción. No dupliques chat, historial, envío, permisos o catálogo. Evita dependencias nuevas y cambios de formato ajenos.
- Mantén un propósito claro por función y componente. Extrae la política pura y pruébala aparte. Usa TypeScript estricto. Se rechazan tipos any, silenciamientos, conversiones inseguras, pruebas desactivadas, esperas arbitrarias y errores ocultos.
- El servidor valida permisos, entorno, pertenencia, revisión, cuota y opciones efectivas. La interfaz nunca concede autoridad. Una recarga no inicia trabajo. Las operaciones repetibles necesitan clave estable y pruebas de concurrencia. Un resultado tardío conserva la identidad del intento.
- Las acciones con costo o efectos externos requieren autorización. Ante incertidumbre, detén los nuevos intentos y muestra lo que falta confirmar. Conserva el trabajo previo.

## Diseño

- Proyectos a la izquierda, una conversación central y detalle a la derecha. Usa los tokens, tipografía, espaciado e iconos del cliente. Evita colores fijos, paneles decorativos y duplicación de acciones.
- Una acción principal por contexto. Textos breves en español. Estados vacíos, carga, operación denegada, desconexión y error deben indicar un siguiente paso válido. Nunca presentes una solicitud como confirmación.
- Mantén borrador, selección, posición y foco por entorno y objetivo. Escape vuelve al origen. Usa controles semánticos con nombre accesible, foco visible y estado comprensible sin color. Respeta el movimiento reducido.
- Verifica 1440, 1024 y 390 px, zoom al 200 %, claro y oscuro, teclado, toque y nombres largos. No aceptes recortes, solapamientos o desplazamiento horizontal de página.

## Validación funcional real

**un botón que no se validó clicándolo = trabajo no terminado**

Prueba en una copia aislada con dos objetivos del mismo repositorio. Escribe un borrador, abre un hijo, cambia de objetivo, vuelve con Escape y recarga. Confirma destinatario, foco y persistencia. Repite con permisos de lectura y respuesta tardía. Para delegación comprueba destino, aislamiento, reintento y evidencia de la misma versión.

Antes de integrar, revisa el diff completo, ejecuta el control de alcance con la lista acordada fuera de la copia del trabajador, formato, lint, tipos, pruebas de regresión y compilación de los componentes afectados. El integrador inspecciona capturas o video por flujo y los archivos generados. Exige revisión independiente para datos, autenticación, permisos, dinero o concurrencia. Cambiar la candidata invalida la revisión afectada.

Documenta en el PR la revisión exacta, comandos, resultados, fallas, límites y reversión. Tras dos correcciones fallidas devuelve la reproducción al integrador. Un fallo de infraestructura sigue pendiente. Distingue implementación, verificación, publicación, integración y despliegue.
