# Seguimiento proyectos equipo de investigación ATENEA

Sitio web estático (GitHub Pages) para hacer seguimiento a los proyectos de investigación con el equipo de asistentes:

- **Panel**: avance de cada proyecto, tareas vencidas, próximas entregas y carga de cada asistente.
- Dentro de cada proyecto, **Tareas**: lista filtrable o tablero (arrastra las fichas entre columnas para cambiar el estado). Cada tarea tiene responsables, fechas, % de avance, prioridad, dependencias y comentarios de seguimiento.
- Dentro de cada proyecto, **Gantt**: cronograma de un proyecto a la vez, agrupado por hitos, con escalas de días, semanas o meses, línea de hoy y tareas vencidas resaltadas.
- **Proyectos** y **Equipo**: altas, ediciones y resumen de cada uno. Cada proyecto define sus propios hitos (con fecha, agrupan las tareas), categorías de tarea, campos personalizados y ficha.

No necesita servidor ni base de datos: los datos se guardan en `data/datos.json` dentro de un repositorio de GitHub y cada cambio queda en el historial de commits (se puede ver quién cambió qué y volver atrás).

## Cómo se guarda

- Cualquiera que abra el sitio puede **ver** los datos (si el repositorio de datos es público).
- Para **guardar**, cada persona entra a ⚙ Ajustes y pega su propio *token* de GitHub. El token solo se guarda en su navegador.
- Los cambios se acumulan en el navegador (no se pierden si se cierra la pestaña) hasta que se pulsa **Guardar en GitHub**.
- Si dos personas guardan casi al mismo tiempo, el sitio avisa antes de sobrescribir.

### Crear el token (cada usuario)

1. GitHub → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token*.
2. *Repository access*: solo el repositorio de los datos.
3. *Repository permissions* → *Contents*: **Read and write**.
4. Copiar el token y pegarlo en ⚙ Ajustes del sitio.

Los asistentes deben ser **colaboradores** del repositorio (Settings → Collaborators) para que su token pueda escribir.

## Publicar en GitHub Pages

1. Subir estos archivos a un repositorio (por ejemplo `seguimiento-investigaciones`).
2. Repositorio → *Settings* → *Pages* → *Source*: **Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. El sitio queda en `https://USUARIO.github.io/seguimiento-investigaciones/` y detecta el repositorio solo.

### Datos privados

En una cuenta gratuita, GitHub Pages exige que el repositorio del sitio sea público, así que `data/datos.json` también lo sería. Para mantener los datos privados:

1. Crear un segundo repositorio **privado** (por ejemplo `seguimiento-datos`) con el archivo `data/datos.json`.
2. En `assets/config.js` del sitio poner `owner` y `repo` de ese repositorio privado.
3. Borrar `data/datos.json` del repositorio público.

Así el sitio es público pero vacío; solo quien tenga acceso al repositorio privado y su token puede ver y editar.

## Probar en el computador

```bash
python3 -m http.server 8000
# abrir http://localhost:8000
```
