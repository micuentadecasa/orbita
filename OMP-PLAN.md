### Migración futura del canvas · tldraw

No forma parte de T00–T09 ni de la puerta A. Evaluar tldraw después de estabilizar T04–T06. Mantener el modelo semántico C4, IDs estables, revisiones y transacciones del anfitrión como fuente de verdad; tldraw solo gestiona canvas, cámara, selección, movimiento y renderizado. Comparar licencia, tamaño del documento, accesibilidad, exportación PNG/HTML y sincronización bidireccional antes de migrar `src/ui/NotesDiagram.tsx`. No almacenar el documento tldraw como sustituto del modelo del proyecto.
### Mejora futura · catálogo canónico y temporal de artefactos

Separar por proyecto los artefactos canónicos que documentan la arquitectura, estrategia y decisiones de los artefactos temporales de exploración, HTML y diagramas creados para una pregunta concreta. Cada documento y diagrama debe conservar `artifactId`, tipo, estado de ciclo de vida, descripción breve escrita por el agente, etiquetas, área, revisión fuente, relaciones y fechas. La descripción y las etiquetas participan en la recuperación semántica local; no se inventan resultados fuera del catálogo.

- **Canónicos:** referencias del proyecto, documentos aprobados y diagramas persistentes usados para explicar el sistema. Se consultan por defecto al documentar.
- **Temporales:** borradores, variantes, experimentos y diagramas de una sesión. Se muestran en un grupo separado y no sustituyen un canónico automáticamente.
- «¿Qué temporales hemos hecho para este proyecto?» filtra solo el proyecto y devuelve título, tipo, descripción, fecha y estado; cada resultado puede abrirse en la tarjeta/canvas grande.
- «Muéstrame el temporal de …» abre el artefacto existente, conserva su modelo y encuadre y no crea otro.
- El usuario puede corregir la clase: `classify_artifact` mueve explícitamente un documento o diagrama entre `temporary` y `canonical`; el cambio conserva ID, descripción, etiquetas, área y revisión.
- El menú debe separar `Canónicos` y `Temporales`, y el canvas debe distinguir visualmente una exploración de una referencia estable. Cambiar de proyecto o área invalida la consulta anterior y no mezcla catálogos.
- La exportación HTML de un documento largo debe escapar el texto como datos y embebir los diagramas del área como SVG estático, sin ejecutar HTML generado.
- Un documento de sesión no se debe presentar como si ya fuera un archivo HTML: el catálogo debe distinguir `Documento de sesión` del artefacto `HTML exportado`. El artefacto HTML debe llevar extensión `.html`, contener el texto largo y los SVG embebidos del área, y conservar el vínculo al documento origen.


## Extensión posterior · automatización supervisada de proyectos

Esta capacidad queda fuera del MVP y no modifica la puerta A ni el orden T00–T09. Después de T09, añadir un modo explícito de **supervisión de proyecto** inspirado en OpenClaw, nunca activado por defecto:

- Si el usuario crea un proyecto y proporciona una ruta de repositorio, el anfitrión valida la ruta, el proyecto, el alcance y los permisos. El agente no recibe shell, Git de escritura ni instrucciones arbitrarias del repositorio.
- En modo solo lectura, el agente puede recorrer el árbol permitido mediante herramientas registradas, construir y mantener documentación de código, aplicación y estrategia, detectar cambios por revisiones y marcar documentos obsoletos.
- Puede revisar estados de máquina observables y seguros —typecheck, pruebas, procesos registrados, logs saneados y estados declarados— para detectar posibles bugs, crear incidencias documentadas y proponer parches. No ejecuta automatizaciones ni cambia el repositorio sin una orden y una transacción aprobada.
- Cada ciclo registra proyecto, revisión, fuente, evidencia, diagnóstico, confianza, hora y resultado. Los estados son `observing`, `documenting`, `suspected_bug`, `needs_review`, `proposed_change`, `applied` y `blocked`; un estado observado no equivale a un fallo confirmado.
- El usuario puede pausar, cancelar, revisar qué se leyó y decidir si permite una ejecución concreta. Sin cron ni vigilancia permanente en esta fase; la futura automatización debe ser opt-in, visible, acotada y revocable.
