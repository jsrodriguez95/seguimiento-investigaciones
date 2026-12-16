/* Seguimiento de investigaciones
 * Sitio estático (GitHub Pages). Los datos viven en un archivo JSON del repositorio
 * y se guardan con la API de GitHub usando un token personal de cada usuario.
 */
(function () {
  'use strict';

  // ---------- Constantes ----------
  const ESTADOS = [
    ['pendiente', 'Pendiente'],
    ['en_progreso', 'En progreso'],
    ['en_revision', 'En revisión'],
    ['bloqueada', 'Bloqueada'],
    ['completada', 'Completada'],
  ];
  const ESTADOS_PROYECTO = [
    ['planeacion', 'Planeación'],
    ['activa', 'Activa'],
    ['pausada', 'Pausada'],
    ['finalizada', 'Finalizada'],
  ];
  const PRIORIDADES = [['baja', 'Baja'], ['media', 'Media'], ['alta', 'Alta']];
  const COLORES = ['#2457d6', '#0f9d8a', '#d9480f', '#7e22ce', '#c2255c', '#2f9e44', '#e8590c', '#1c7ed6', '#5f3dc4', '#868e96'];
  const LS_CONFIG = 'si-config';
  const LS_BORRADOR = 'si-borrador';
  const NOMBRE_ESTADO = Object.fromEntries(ESTADOS);
  const NOMBRE_ESTADO_P = Object.fromEntries(ESTADOS_PROYECTO);
  // localStorage puede no estar disponible (navegación privada, marcos aislados)
  const almacen = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } },
  };

  // ---------- Estado ----------
  let datos = { version: 1, asistentes: [], proyectos: [], tareas: [] };
  let sha = null;            // sha del archivo en GitHub cuando se cargó
  let sucio = false;         // hay cambios sin guardar
  let vista = (location.hash || '#panel').slice(1);
  const filtros = { proyecto: '', asistente: '', estado: '', texto: '', modo: 'tabla', ocultarCompletadas: false };
  const gantt = { proyecto: '', asistente: '', escala: 'semana', colorPor: 'proyecto' };

  const config = Object.assign(
    { owner: '', repo: '', branch: 'main', ruta: 'data/datos.json', token: '', usuario: '' },
    detectarRepo(),
    window.SI_CONFIG || {},
    JSON.parse(almacen.get(LS_CONFIG) || '{}')
  );

  function detectarRepo() {
    const h = location.hostname;
    if (!h.endsWith('.github.io')) return {};
    const owner = h.replace('.github.io', '');
    const seg = location.pathname.split('/').filter(Boolean)[0];
    return { owner, repo: seg && !seg.includes('.') ? seg : h };
  }

  // ---------- Utilidades ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const hoyISO = () => { const d = new Date(); return aISO(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); };
  const aMs = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const aISO = (ms) => new Date(ms).toISOString().slice(0, 10);
  const DIA = 86400000;
  const dias = (a, b) => Math.round((aMs(b) - aMs(a)) / DIA);
  const sumar = (iso, n) => aISO(aMs(iso) + n * DIA);
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmt = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${+d} ${MESES[+m - 1]} ${y}`; };
  const fmtCorto = (iso) => { if (!iso) return '—'; const [, m, d] = iso.split('-'); return `${+d} ${MESES[+m - 1]}`; };
  const iniciales = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');

  const proyecto = (id) => datos.proyectos.find((p) => p.id === id);
  const asistente = (id) => datos.asistentes.find((a) => a.id === id);
  const tarea = (id) => datos.tareas.find((t) => t.id === id);
  const tareasDe = (pid) => datos.tareas.filter((t) => t.proyectoId === pid);
  const estaVencida = (t) => t.estado !== 'completada' && t.fin && t.fin < hoyISO();

  function avanceProyecto(pid) {
    const ts = tareasDe(pid).filter((t) => !t.hito);
    if (!ts.length) return 0;
    let peso = 0, suma = 0;
    ts.forEach((t) => { const w = Math.max(1, dias(t.inicio, t.fin) + 1); peso += w; suma += w * (t.avance || 0); });
    return Math.round(suma / peso);
  }
  function rangoProyecto(pid) {
    const p = proyecto(pid); const ts = tareasDe(pid);
    const ini = [p.inicio, ...ts.map((t) => t.inicio)].filter(Boolean).sort()[0];
    const fin = [p.fin, ...ts.map((t) => t.fin)].filter(Boolean).sort().pop();
    return { ini, fin };
  }

  function toast(msg, ms = 3000) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('visible');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('visible'), ms);
  }

  function avatares(ids) {
    return (ids || []).map(asistente).filter(Boolean)
      .map((a) => `<span class="avatar" style="background:${a.color}" title="${esc(a.nombre)}">${esc(iniciales(a.nombre))}</span>`).join('') || '<span class="muted">Sin asignar</span>';
  }
  const etiquetaEstado = (e) => `<span class="etiqueta-estado e-${e}">${esc(NOMBRE_ESTADO[e] || e)}</span>`;
  const barra = (v, color) => `<div class="progreso"><span style="width:${v}%;${color ? 'background:' + color : ''}"></span></div>`;
  const opciones = (lista, sel, vacio) => (vacio !== undefined ? `<option value="">${esc(vacio)}</option>` : '') +
    lista.map(([v, n]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');

  // ---------- Persistencia ----------
  const b64aTexto = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
  const textoAB64 = (txt) => { const bytes = new TextEncoder().encode(txt); let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
  const urlApi = () => `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${config.ruta.split('/').map(encodeURIComponent).join('/')}`;

  async function leerDesdeGitHub() {
    const headers = { Accept: 'application/vnd.github+json' };
    if (config.token) headers.Authorization = 'Bearer ' + config.token;
    const r = await fetch(urlApi() + '?ref=' + encodeURIComponent(config.branch) + '&t=' + Date.now(), { headers, cache: 'no-store' });
    if (!r.ok) throw new Error('GitHub respondió ' + r.status);
    const j = await r.json();
    return { contenido: JSON.parse(b64aTexto(j.content)), sha: j.sha };
  }

  async function cargar() {
    let origen = '';
    try {
      if (config.owner && config.repo) {
        const r = await leerDesdeGitHub();
        datos = r.contenido; sha = r.sha; origen = `${config.owner}/${config.repo}`;
      } else throw new Error('sin repo');
    } catch (e) {
      try {
        const r = await fetch(config.ruta + '?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        datos = await r.json(); origen = 'archivo local del sitio';
      } catch (e2) {
        origen = 'sin datos (no se pudo leer el archivo)';
        toast('No se pudieron cargar los datos. Revisa los ajustes (⚙).', 6000);
      }
    }
    normalizar();
    const borrador = JSON.parse(almacen.get(LS_BORRADOR) || 'null');
    if (borrador && borrador.datos && confirm('Hay cambios sin guardar de una sesión anterior en este navegador. ¿Quieres recuperarlos?')) {
      datos = borrador.datos; normalizar(); marcarSucio(true);
    } else if (borrador) almacen.del(LS_BORRADOR);
    $('#subtitulo').textContent = 'Datos: ' + origen;
    actualizarEstado();
    render();
  }

  function normalizar() {
    datos.asistentes = datos.asistentes || [];
    datos.proyectos = datos.proyectos || [];
    datos.tareas = datos.tareas || [];
    datos.tareas.forEach((t) => {
      t.asignados = t.asignados || []; t.dependencias = t.dependencias || []; t.comentarios = t.comentarios || [];
      t.avance = Number(t.avance) || 0; t.estado = t.estado || 'pendiente';
      if (!t.fin) t.fin = t.inicio; if (!t.inicio) t.inicio = t.fin || hoyISO(); if (!t.fin) t.fin = t.inicio;
    });
  }

  function marcarSucio(v = true) {
    sucio = v;
    if (v) almacen.set(LS_BORRADOR, JSON.stringify({ datos, fecha: new Date().toISOString() }));
    else almacen.del(LS_BORRADOR);
    actualizarEstado();
  }
  function actualizarEstado() {
    const p = $('#estadoGuardado');
    if (sucio) { p.textContent = 'Cambios sin guardar'; p.className = 'pill sucio'; }
    else { p.textContent = config.token ? 'Sincronizado' : 'Solo lectura'; p.className = 'pill ' + (config.token ? 'ok' : ''); }
    $('#btnGuardar').disabled = !sucio;
  }

  async function guardar() {
    if (!config.token || !config.owner || !config.repo) {
      toast('Para guardar necesitas configurar el repositorio y tu token en Ajustes (⚙).', 5000);
      abrirAjustes(); return;
    }
    const btn = $('#btnGuardar'); btn.disabled = true; btn.textContent = 'Guardando…';
    try {
      let actual = null;
      try { actual = await leerDesdeGitHub(); } catch (e) { /* archivo nuevo */ }
      if (actual && sha && actual.sha !== sha) {
        if (!confirm('Alguien más guardó cambios desde que abriste la página. Si continúas, sus cambios se reemplazarán por los tuyos.\n\nAceptar = sobrescribir · Cancelar = no guardar (puedes exportar tu copia y recargar)')) {
          btn.textContent = 'Guardar en GitHub'; actualizarEstado(); return;
        }
      }
      datos.actualizado = new Date().toISOString();
      datos.actualizadoPor = config.usuario || '';
      const cuerpo = {
        message: `Actualizar seguimiento${config.usuario ? ' (' + config.usuario + ')' : ''}`,
        content: textoAB64(JSON.stringify(datos, null, 2) + '\n'),
        branch: config.branch,
      };
      if (actual) cuerpo.sha = actual.sha;
      const r = await fetch(urlApi(), {
        method: 'PUT',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error((j.message || 'Error ' + r.status) + (r.status === 401 || r.status === 403 ? ' (revisa el token y sus permisos)' : ''));
      }
      const j = await r.json(); sha = j.content.sha;
      marcarSucio(false); toast('Guardado en GitHub ✓');
    } catch (e) {
      toast('No se pudo guardar: ' + e.message, 7000);
    } finally {
      btn.textContent = 'Guardar en GitHub'; actualizarEstado();
    }
  }

  function cambio() { marcarSucio(true); render(); }

  // ---------- Modal genérico ----------
  function abrirModal({ titulo, cuerpo, alGuardar, alEliminar, alAbrir, textoAceptar = 'Guardar' }) {
    const m = $('#modal');
    $('#modalTitulo').textContent = titulo;
    $('#modalCuerpo').innerHTML = cuerpo;
    $('#modalAceptar').textContent = textoAceptar;
    $('#modalAceptar').style.display = alGuardar ? '' : 'none';
    const el = $('#modalEliminar'); el.style.display = alEliminar ? '' : 'none';
    el.onclick = () => { if (confirm('¿Seguro que quieres eliminarlo?')) { alEliminar(); m.close(); } };
    $('#modalCancelar').onclick = () => m.close();
    $('#modalForm').onsubmit = (ev) => {
      ev.preventDefault();
      if (alGuardar && alGuardar($('#modalCuerpo')) !== false) m.close();
    };
    m.showModal();
    if (alAbrir) alAbrir($('#modalCuerpo'));
  }
  // etq es siempre texto propio del sitio (puede llevar HTML simple)
  const campo = (etq, html, completo) => `<div class="${completo ? 'completo' : ''}"><label>${etq}</label>${html}</div>`;
  const val = (c, n) => { const e = c.querySelector(`[name="${n}"]`); return e ? e.value.trim() : ''; };
  const marcados = (c, n) => $$(`[name="${n}"]:checked`, c).map((e) => e.value);

  // ---------- Formularios ----------
  function editarTarea(id, preset = {}) {
    const nueva = !id;
    const t = nueva ? Object.assign({
      id: uid('t'), proyectoId: filtros.proyecto || gantt.proyecto || (datos.proyectos[0] || {}).id || '', titulo: '', descripcion: '',
      asignados: [], inicio: hoyISO(), fin: sumar(hoyISO(), 7), avance: 0, estado: 'pendiente', prioridad: 'media',
      hito: false, dependencias: [], comentarios: [],
    }, preset) : tarea(id);
    if (!datos.proyectos.length) { toast('Primero crea una investigación.'); return; }

    const depsHtml = (pid) => {
      const otras = tareasDe(pid).filter((x) => x.id !== t.id);
      return otras.length ? `<div class="casillas">${otras.map((x) => `<label><input type="checkbox" name="dependencias" value="${x.id}" ${t.dependencias.includes(x.id) ? 'checked' : ''}>${esc(x.titulo)}</label>`).join('')}</div>` : '<span class="muted">No hay otras tareas en esta investigación.</span>';
    };
    const cuerpo = [
      campo('Título', `<input name="titulo" required value="${esc(t.titulo)}">`, true),
      campo('Investigación', `<select name="proyectoId">${opciones(datos.proyectos.map((p) => [p.id, p.nombre]), t.proyectoId)}</select>`),
      campo('Estado', `<select name="estado">${opciones(ESTADOS, t.estado)}</select>`),
      campo('Asignada a', datos.asistentes.length ? `<div class="casillas">${datos.asistentes.map((a) => `<label><input type="checkbox" name="asignados" value="${a.id}" ${t.asignados.includes(a.id) ? 'checked' : ''}><span class="punto" style="background:${a.color}"></span>${esc(a.nombre)}</label>`).join('')}</div>` : '<span class="muted">Agrega asistentes en la pestaña Equipo.</span>', true),
      campo('Inicio', `<input type="date" name="inicio" required value="${t.inicio}">`),
      campo('Fin', `<input type="date" name="fin" required value="${t.fin}">`),
      campo('Avance: <span id="avVal">' + t.avance + '%</span>', `<input type="range" name="avance" min="0" max="100" step="5" value="${t.avance}">`),
      campo('Prioridad', `<select name="prioridad">${opciones(PRIORIDADES, t.prioridad)}</select>`),
      campo('', `<div class="casillas"><label><input type="checkbox" name="hito" ${t.hito ? 'checked' : ''}>Es un hito (entrega o fecha clave)</label></div>`, true),
      campo('Depende de', `<div id="depsCont">${depsHtml(t.proyectoId)}</div>`, true),
      campo('Descripción', `<textarea name="descripcion">${esc(t.descripcion)}</textarea>`, true),
      campo('Comentarios y seguimiento', `<div>${t.comentarios.map((c) => `<div class="comentario"><div class="autor">${esc(c.autor || 'Anónimo')} · ${fmt(c.fecha)}</div>${esc(c.texto)}</div>`).join('') || '<p class="muted">Sin comentarios aún.</p>'}</div><textarea name="nuevoComentario" placeholder="Agregar un comentario de avance…"></textarea>`, true),
    ].join('');

    abrirModal({
      titulo: nueva ? 'Nueva tarea' : 'Editar tarea',
      cuerpo,
      alAbrir: (c) => {
        const r = c.querySelector('[name="avance"]');
        r.oninput = () => { $('#avVal').textContent = r.value + '%'; };
        c.querySelector('[name="proyectoId"]').onchange = (e) => { $('#depsCont').innerHTML = depsHtml(e.target.value); };
        c.querySelector('[name="titulo"]').focus();
      },
      alGuardar: (c) => {
        const inicio = val(c, 'inicio'), fin = val(c, 'fin');
        if (fin < inicio) { toast('La fecha de fin no puede ser anterior al inicio.'); return false; }
        const antes = t.estado;
        Object.assign(t, {
          titulo: val(c, 'titulo'), proyectoId: val(c, 'proyectoId'), estado: val(c, 'estado'),
          asignados: marcados(c, 'asignados'), inicio, fin, avance: Number(val(c, 'avance')),
          prioridad: val(c, 'prioridad'), hito: c.querySelector('[name="hito"]').checked,
          dependencias: marcados(c, 'dependencias'), descripcion: val(c, 'descripcion'),
        });
        if (t.avance === 100 && t.estado !== 'completada' && antes === t.estado) t.estado = 'completada';
        if (t.estado === 'completada') { t.avance = 100; t.completadaEl = t.completadaEl || hoyISO(); } else delete t.completadaEl;
        const nc = val(c, 'nuevoComentario');
        if (nc) t.comentarios.push({ autor: config.usuario || 'Anónimo', fecha: hoyISO(), texto: nc });
        if (nueva) datos.tareas.push(t);
        cambio();
      },
      alEliminar: nueva ? null : () => {
        datos.tareas = datos.tareas.filter((x) => x.id !== t.id);
        datos.tareas.forEach((x) => { x.dependencias = x.dependencias.filter((d) => d !== t.id); });
        cambio();
      },
    });
  }

  function editarProyecto(id) {
    const nueva = !id;
    const p = nueva ? { id: uid('p'), nombre: '', descripcion: '', lider: config.usuario || '', inicio: hoyISO(), fin: sumar(hoyISO(), 180), estado: 'activa', color: COLORES[datos.proyectos.length % COLORES.length] } : proyecto(id);
    abrirModal({
      titulo: nueva ? 'Nueva investigación' : 'Editar investigación',
      cuerpo: [
        campo('Nombre', `<input name="nombre" required value="${esc(p.nombre)}">`, true),
        campo('Investigador(a) principal', `<input name="lider" value="${esc(p.lider)}">`),
        campo('Estado', `<select name="estado">${opciones(ESTADOS_PROYECTO, p.estado)}</select>`),
        campo('Inicio', `<input type="date" name="inicio" value="${p.inicio || ''}">`),
        campo('Fin previsto', `<input type="date" name="fin" value="${p.fin || ''}">`),
        campo('Color', `<input type="color" name="color" value="${p.color}">`),
        campo('Financiación / código', `<input name="codigo" value="${esc(p.codigo || '')}">`),
        campo('Descripción / objetivo', `<textarea name="descripcion">${esc(p.descripcion)}</textarea>`, true),
      ].join(''),
      alAbrir: (c) => c.querySelector('[name="nombre"]').focus(),
      alGuardar: (c) => {
        Object.assign(p, { nombre: val(c, 'nombre'), lider: val(c, 'lider'), estado: val(c, 'estado'), inicio: val(c, 'inicio'), fin: val(c, 'fin'), color: val(c, 'color'), codigo: val(c, 'codigo'), descripcion: val(c, 'descripcion') });
        if (nueva) datos.proyectos.push(p);
        cambio();
      },
      alEliminar: nueva ? null : () => {
        const n = tareasDe(p.id).length;
        if (n && !confirm(`Esta investigación tiene ${n} tareas que también se eliminarán. ¿Continuar?`)) return;
        datos.proyectos = datos.proyectos.filter((x) => x.id !== p.id);
        datos.tareas = datos.tareas.filter((x) => x.proyectoId !== p.id);
        cambio();
      },
    });
  }

  function editarAsistente(id) {
    const nueva = !id;
    const a = nueva ? { id: uid('a'), nombre: '', rol: 'Asistente de investigación', correo: '', github: '', color: COLORES[(datos.asistentes.length + 3) % COLORES.length] } : asistente(id);
    abrirModal({
      titulo: nueva ? 'Nuevo integrante' : 'Editar integrante',
      cuerpo: [
        campo('Nombre', `<input name="nombre" required value="${esc(a.nombre)}">`, true),
        campo('Rol', `<input name="rol" value="${esc(a.rol)}">`),
        campo('Color', `<input type="color" name="color" value="${a.color}">`),
        campo('Correo', `<input type="email" name="correo" value="${esc(a.correo)}">`),
        campo('Usuario de GitHub (opcional)', `<input name="github" value="${esc(a.github)}">`),
      ].join(''),
      alAbrir: (c) => c.querySelector('[name="nombre"]').focus(),
      alGuardar: (c) => {
        Object.assign(a, { nombre: val(c, 'nombre'), rol: val(c, 'rol'), color: val(c, 'color'), correo: val(c, 'correo'), github: val(c, 'github') });
        if (nueva) datos.asistentes.push(a);
        cambio();
      },
      alEliminar: nueva ? null : () => {
        datos.asistentes = datos.asistentes.filter((x) => x.id !== a.id);
        datos.tareas.forEach((t) => { t.asignados = t.asignados.filter((x) => x !== a.id); });
        cambio();
      },
    });
  }

  function abrirAjustes() {
    abrirModal({
      titulo: 'Ajustes',
      textoAceptar: 'Guardar ajustes',
      cuerpo: [
        campo('Tu nombre (aparece en comentarios y en el historial)', `<input name="usuario" value="${esc(config.usuario)}">`, true),
        campo('Dueño del repositorio (usuario u organización)', `<input name="owner" value="${esc(config.owner)}">`),
        campo('Repositorio', `<input name="repo" value="${esc(config.repo)}">`),
        campo('Rama', `<input name="branch" value="${esc(config.branch)}">`),
        campo('Archivo de datos', `<input name="ruta" value="${esc(config.ruta)}">`),
        campo('Token de GitHub (solo se guarda en este navegador)', `<input type="password" name="token" value="${esc(config.token)}" placeholder="github_pat_…" autocomplete="off">`, true),
        `<div class="completo ayuda">
          <strong>¿Cómo obtener un token?</strong> En GitHub ve a <em>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</em>.
          Elige solo este repositorio y en <em>Repository permissions</em> da <code>Contents: Read and write</code>.
          Cada asistente usa su propio token; para poder guardar debe ser colaborador del repositorio.
          Sin token puedes ver todo, pero no guardar.
        </div>`,
        `<div class="completo" style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="ajExportar">Exportar copia (JSON)</button>
          <button type="button" id="ajImportar">Importar JSON</button>
          <button type="button" id="ajRecargar">Recargar desde GitHub</button>
          <input type="file" id="ajArchivo" accept="application/json" hidden>
        </div>`,
      ].join(''),
      alAbrir: (c) => {
        $('#ajExportar', c).onclick = exportar;
        $('#ajImportar', c).onclick = () => $('#ajArchivo', c).click();
        $('#ajArchivo', c).onchange = (e) => importar(e.target.files[0]);
        $('#ajRecargar', c).onclick = () => {
          if (sucio && !confirm('Perderás los cambios sin guardar. ¿Recargar?')) return;
          almacen.del(LS_BORRADOR); sucio = false; $('#modal').close(); cargar();
        };
      },
      alGuardar: (c) => {
        const repoCambio = ['owner', 'repo', 'branch', 'ruta'].some((k) => val(c, k) !== config[k]);
        ['usuario', 'owner', 'repo', 'branch', 'ruta', 'token'].forEach((k) => { config[k] = val(c, k); });
        almacen.set(LS_CONFIG, JSON.stringify(config));
        actualizarEstado(); toast('Ajustes guardados');
        if (repoCambio && (!sucio || confirm('Cambiaste el repositorio. ¿Cargar los datos de ahí? (se descartan cambios sin guardar)'))) {
          almacen.del(LS_BORRADOR); sucio = false; cargar();
        }
      },
    });
  }

  function exportar() {
    const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `seguimiento-${hoyISO()}.json`; a.click(); URL.revokeObjectURL(a.href);
  }
  function importar(archivo) {
    if (!archivo) return;
    archivo.text().then((txt) => {
      const d = JSON.parse(txt);
      if (!d.tareas || !d.proyectos) throw new Error('formato no reconocido');
      datos = d; normalizar(); $('#modal').close(); cambio(); toast('Datos importados. Recuerda guardar en GitHub.');
    }).catch((e) => toast('No se pudo importar: ' + e.message));
  }

  // ---------- Vistas ----------
  function render() {
    $$('#tabs button').forEach((b) => b.classList.toggle('activa', b.dataset.vista === vista));
    const v = $('#vista');
    ({ panel: vistaPanel, tareas: vistaTareas, gantt: vistaGantt, proyectos: vistaProyectos, equipo: vistaEquipo }[vista] || vistaPanel)(v);
  }

  function filaTareaLista(t) {
    const p = proyecto(t.proyectoId) || {};
    return `<li data-tarea="${t.id}"><span class="punto" style="background:${p.color || '#999'}"></span>
      <span style="flex:1">${esc(t.titulo)} <span class="muted">· ${esc(p.nombre || '')}</span></span>
      ${avatares(t.asignados)}<span class="${estaVencida(t) ? 'vencida' : 'muted'}" style="min-width:70px;text-align:right">${fmtCorto(t.fin)}</span></li>`;
  }

  function vistaPanel(v) {
    const hoy = hoyISO(), en14 = sumar(hoy, 14), hace7 = sumar(hoy, -7);
    const abiertas = datos.tareas.filter((t) => t.estado !== 'completada');
    const vencidas = abiertas.filter(estaVencida).sort((a, b) => a.fin.localeCompare(b.fin));
    const proximas = abiertas.filter((t) => t.fin >= hoy && t.fin <= en14).sort((a, b) => a.fin.localeCompare(b.fin));
    const bloqueadas = abiertas.filter((t) => t.estado === 'bloqueada');
    const completadasSemana = datos.tareas.filter((t) => t.completadaEl && t.completadaEl >= hace7).length;
    const activas = datos.proyectos.filter((p) => p.estado === 'activa' || p.estado === 'planeacion');

    if (!datos.proyectos.length) {
      v.innerHTML = `<div class="tarjeta vacio"><h2>Aún no hay investigaciones</h2><p>Empieza creando tu primera investigación y agrega a tu equipo.</p><button class="primario" id="crearP">Crear investigación</button></div>`;
      $('#crearP').onclick = () => editarProyecto(); return;
    }

    v.innerHTML = `
      <div class="kpis">
        <div class="tarjeta kpi"><div class="valor">${activas.length}</div><div class="etiqueta">Investigaciones en curso</div></div>
        <div class="tarjeta kpi"><div class="valor">${abiertas.length}</div><div class="etiqueta">Tareas abiertas</div></div>
        <div class="tarjeta kpi"><div class="valor ${vencidas.length ? 'vencida' : ''}">${vencidas.length}</div><div class="etiqueta">Tareas vencidas</div></div>
        <div class="tarjeta kpi"><div class="valor">${bloqueadas.length}</div><div class="etiqueta">Bloqueadas</div></div>
        <div class="tarjeta kpi"><div class="valor">${completadasSemana}</div><div class="etiqueta">Completadas últimos 7 días</div></div>
      </div>
      <div class="grid">
        <div class="tarjeta"><h3>Avance por investigación</h3>
          ${activas.map((p) => { const av = avanceProyecto(p.id); const r = rangoProyecto(p.id); return `<div style="margin-bottom:14px;cursor:pointer" data-proy="${p.id}">
            <div class="fila-meta"><span style="color:var(--texto);font-weight:600"><span class="punto" style="background:${p.color}"></span>${esc(p.nombre)}</span><span>${av}%</span></div>
            ${barra(av, p.color)}<div class="fila-meta"><span>${fmt(r.ini)} → ${fmt(r.fin)}</span><span>${tareasDe(p.id).filter((t) => t.estado !== 'completada').length} abiertas</span></div></div>`; }).join('') || '<p class="muted">No hay investigaciones activas.</p>'}
        </div>
        <div class="tarjeta"><h3>Vencidas</h3><ul class="lista-simple">${vencidas.map(filaTareaLista).join('') || '<p class="muted">Nada vencido 🎉</p>'}</ul></div>
        <div class="tarjeta"><h3>Vencen en los próximos 14 días</h3><ul class="lista-simple">${proximas.map(filaTareaLista).join('') || '<p class="muted">Sin entregas próximas.</p>'}</ul></div>
        <div class="tarjeta"><h3>Carga del equipo</h3>
          ${datos.asistentes.map((a) => { const ts = abiertas.filter((t) => t.asignados.includes(a.id)); const ven = ts.filter(estaVencida).length; return `<div class="fila-meta" style="color:var(--texto);cursor:pointer" data-asis="${a.id}"><span><span class="punto" style="background:${a.color}"></span>${esc(a.nombre)}</span><span>${ts.length} abiertas${ven ? ` · <span class="vencida">${ven} vencidas</span>` : ''}</span></div>`; }).join('') || '<p class="muted">Agrega integrantes en la pestaña Equipo.</p>'}
        </div>
      </div>`;
    enlazarComunes(v);
  }

  function enlazarComunes(v) {
    $$('[data-tarea]', v).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
    $$('[data-proy]', v).forEach((e) => { e.onclick = () => { gantt.proyecto = e.dataset.proy; irA('gantt'); }; });
    $$('[data-asis]', v).forEach((e) => { e.onclick = () => { filtros.asistente = e.dataset.asis; filtros.proyecto = ''; irA('tareas'); }; });
  }

  function tareasFiltradas() {
    const q = filtros.texto.toLowerCase();
    return datos.tareas.filter((t) =>
      (!filtros.proyecto || t.proyectoId === filtros.proyecto) &&
      (!filtros.asistente || (filtros.asistente === '_ninguno' ? !t.asignados.length : t.asignados.includes(filtros.asistente))) &&
      (!filtros.estado || (filtros.estado === '_vencidas' ? estaVencida(t) : t.estado === filtros.estado)) &&
      (!filtros.ocultarCompletadas || t.estado !== 'completada') &&
      (!q || (t.titulo + ' ' + t.descripcion).toLowerCase().includes(q))
    ).sort((a, b) => a.fin.localeCompare(b.fin));
  }

  function barraFiltros(extra = '') {
    return `
      <div class="campo"><label>Investigación</label><select id="fProy">${opciones(datos.proyectos.map((p) => [p.id, p.nombre]), filtros.proyecto, 'Todas')}</select></div>
      <div class="campo"><label>Asignada a</label><select id="fAsis">${opciones([...datos.asistentes.map((a) => [a.id, a.nombre]), ['_ninguno', 'Sin asignar']], filtros.asistente, 'Todos')}</select></div>
      ${extra}`;
  }

  function vistaTareas(v) {
    const ts = tareasFiltradas();
    v.innerHTML = `
      <div class="barra">
        ${barraFiltros(`<div class="campo"><label>Estado</label><select id="fEst">${opciones([...ESTADOS, ['_vencidas', 'Vencidas']], filtros.estado, 'Todos')}</select></div>
        <div class="campo"><label>Buscar</label><input id="fTxt" value="${esc(filtros.texto)}" placeholder="Título o descripción"></div>
        <div class="casillas"><label><input type="checkbox" id="fOcultar" ${filtros.ocultarCompletadas ? 'checked' : ''}>Ocultar completadas</label></div>`)}
        <span class="espacio"></span>
        <div class="casillas"><button id="mTabla" class="${filtros.modo === 'tabla' ? 'primario' : ''}">Lista</button><button id="mTablero" class="${filtros.modo === 'tablero' ? 'primario' : ''}">Tablero</button></div>
        <button class="primario" id="nuevaT">+ Nueva tarea</button>
      </div>
      <div id="contTareas"></div>`;
    const cont = $('#contTareas');
    if (filtros.modo === 'tabla') {
      cont.innerHTML = ts.length ? `<div class="tabla-envoltorio"><table><thead><tr><th>Tarea</th><th>Investigación</th><th>Asignada a</th><th>Inicio</th><th>Fin</th><th style="width:140px">Avance</th><th>Estado</th></tr></thead><tbody>
        ${ts.map((t) => { const p = proyecto(t.proyectoId) || {}; return `<tr class="clic" data-tarea="${t.id}">
          <td>${t.hito ? '◆ ' : ''}${esc(t.titulo)}${t.prioridad === 'alta' ? ' <span class="vencida" title="Prioridad alta">!</span>' : ''}</td>
          <td><span class="punto" style="background:${p.color || '#999'}"></span>${esc(p.nombre || '—')}</td>
          <td>${avatares(t.asignados)}</td><td>${fmtCorto(t.inicio)}</td>
          <td class="${estaVencida(t) ? 'vencida' : ''}">${fmtCorto(t.fin)}</td>
          <td><div class="fila-meta" style="margin:0 0 3px"><span></span><span>${t.avance}%</span></div>${barra(t.avance, p.color)}</td>
          <td>${etiquetaEstado(t.estado)}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<div class="tarjeta vacio">No hay tareas con estos filtros.</div>';
    } else {
      cont.innerHTML = `<div class="kanban">${ESTADOS.map(([e, n]) => { const col = ts.filter((t) => t.estado === e); return `
        <div class="columna" data-estado="${e}"><h3><span>${n}</span><span class="muted">${col.length}</span></h3>
        ${col.map((t) => { const p = proyecto(t.proyectoId) || {}; return `<div class="ficha" draggable="true" data-tarea="${t.id}" style="border-left-color:${p.color || '#999'}">
          <div class="titulo">${t.hito ? '◆ ' : ''}${esc(t.titulo)}</div><div class="muted" style="margin-bottom:6px">${esc(p.nombre || '')}</div>
          ${barra(t.avance, p.color)}<div class="fila-meta"><span>${avatares(t.asignados)}</span><span class="${estaVencida(t) ? 'vencida' : ''}">${fmtCorto(t.fin)}</span></div></div>`; }).join('')}
        </div>`; }).join('')}</div>`;
      $$('.ficha', cont).forEach((f) => { f.ondragstart = (e) => e.dataTransfer.setData('text/plain', f.dataset.tarea); });
      $$('.columna', cont).forEach((c) => {
        c.ondragover = (e) => { e.preventDefault(); c.classList.add('sobre'); };
        c.ondragleave = () => c.classList.remove('sobre');
        c.ondrop = (e) => {
          e.preventDefault(); c.classList.remove('sobre');
          const t = tarea(e.dataTransfer.getData('text/plain')); if (!t || t.estado === c.dataset.estado) return;
          t.estado = c.dataset.estado;
          if (t.estado === 'completada') { t.avance = 100; t.completadaEl = hoyISO(); } else delete t.completadaEl;
          cambio();
        };
      });
    }
    $('#fProy').onchange = (e) => { filtros.proyecto = e.target.value; render(); };
    $('#fAsis').onchange = (e) => { filtros.asistente = e.target.value; render(); };
    $('#fEst').onchange = (e) => { filtros.estado = e.target.value; render(); };
    $('#fOcultar').onchange = (e) => { filtros.ocultarCompletadas = e.target.checked; render(); };
    $('#fTxt').oninput = (e) => { filtros.texto = e.target.value; clearTimeout(vistaTareas._t); vistaTareas._t = setTimeout(() => { render(); const i = $('#fTxt'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#mTabla').onclick = () => { filtros.modo = 'tabla'; render(); };
    $('#mTablero').onclick = () => { filtros.modo = 'tablero'; render(); };
    $('#nuevaT').onclick = () => editarTarea();
    $$('[data-tarea]', cont).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
  }

  function vistaGantt(v) {
    const escalas = { dia: 34, semana: 16, mes: 5 };
    const dw = escalas[gantt.escala];
    const proys = datos.proyectos.filter((p) => !gantt.proyecto || p.id === gantt.proyecto);
    const filtraT = (t) => !gantt.asistente || t.asignados.includes(gantt.asistente);

    v.innerHTML = `
      <div class="barra">
        <div class="campo"><label>Investigación</label><select id="gProy">${opciones(datos.proyectos.map((p) => [p.id, p.nombre]), gantt.proyecto, 'Todas')}</select></div>
        <div class="campo"><label>Asignada a</label><select id="gAsis">${opciones(datos.asistentes.map((a) => [a.id, a.nombre]), gantt.asistente, 'Todos')}</select></div>
        <div class="campo"><label>Escala</label><select id="gEsc">${opciones([['dia', 'Días'], ['semana', 'Semanas'], ['mes', 'Meses']], gantt.escala)}</select></div>
        <div class="campo"><label>Color de barras</label><select id="gColor">${opciones([['proyecto', 'Por investigación'], ['asistente', 'Por asistente'], ['estado', 'Por estado']], gantt.colorPor)}</select></div>
        <span class="espacio"></span>
        <button id="gHoy">Ir a hoy</button>
        <button class="primario" id="gNueva">+ Nueva tarea</button>
      </div>
      <div class="gantt" id="ganttCont"></div>
      <p class="muted" style="margin-top:8px">Clic en una barra o nombre para editar. ◆ = hito. Borde rojo = vencida. La línea roja vertical es hoy.</p>`;

    $('#gProy').onchange = (e) => { gantt.proyecto = e.target.value; render(); };
    $('#gAsis').onchange = (e) => { gantt.asistente = e.target.value; render(); };
    $('#gEsc').onchange = (e) => { gantt.escala = e.target.value; render(); };
    $('#gColor').onchange = (e) => { gantt.colorPor = e.target.value; render(); };
    $('#gNueva').onclick = () => editarTarea(null, gantt.proyecto ? { proyectoId: gantt.proyecto } : {});

    const todas = proys.flatMap((p) => tareasDe(p.id).filter(filtraT));
    const fechas = [...todas.flatMap((t) => [t.inicio, t.fin]), ...proys.flatMap((p) => [p.inicio, p.fin]), hoyISO()].filter(Boolean).sort();
    const cont = $('#ganttCont');
    if (!proys.length) { cont.innerHTML = '<div class="vacio">No hay investigaciones.</div>'; return; }

    // Rango con margen, alineado a inicio de semana/mes
    let ini = sumar(fechas[0], -7), fin = sumar(fechas[fechas.length - 1], 21);
    if (gantt.escala === 'mes') { ini = ini.slice(0, 8) + '01'; }
    else { const dow = (new Date(aMs(ini)).getUTCDay() + 6) % 7; ini = sumar(ini, -dow); }
    const total = dias(ini, fin) + 1;
    const ancho = total * dw;
    const x = (iso) => dias(ini, iso) * dw;

    // Escalas
    let sup = '', inf = '', fondo = '';
    for (let i = 0; i < total; i++) {
      const d = sumar(ini, i); const [y, m, dd] = d.split('-').map(Number);
      const dow = (new Date(aMs(d)).getUTCDay() + 6) % 7;
      if (gantt.escala === 'mes') {
        if (dd === 1 || i === 0) {
          const finMes = Math.min(total - i, new Date(Date.UTC(y, m, 0)).getUTCDate() - dd + 1);
          inf += `<span style="left:${i * dw}px;width:${finMes * dw}px">${MESES[m - 1]}</span>`;
          if (m === 1 || i === 0) sup += `<span style="left:${i * dw}px;width:${Math.min(total - i, dias(d, `${y + 1}-01-01`)) * dw}px">${y}</span>`;
        }
      } else {
        if (dd === 1 || i === 0) {
          const finMes = Math.min(total - i, new Date(Date.UTC(y, m, 0)).getUTCDate() - dd + 1);
          sup += `<span style="left:${i * dw}px;width:${finMes * dw}px">${MESES[m - 1]} ${y}</span>`;
        }
        if (gantt.escala === 'dia') inf += `<span style="left:${i * dw}px;width:${dw}px;text-align:center">${dd}</span>`;
        else if (dow === 0) inf += `<span style="left:${i * dw}px;width:${7 * dw}px">${dd}</span>`;
        if (dow >= 5) fondo += `<div class="g-finde" style="left:${i * dw}px;width:${dw}px"></div>`;
      }
    }
    const hoyX = x(hoyISO());
    const capaFondo = `${fondo}<div class="g-hoy" style="left:${hoyX + dw / 2}px"></div>`;

    const colorDe = (t, p) => {
      if (gantt.colorPor === 'asistente') { const a = asistente(t.asignados[0]); return a ? a.color : '#9aa1ab'; }
      if (gantt.colorPor === 'estado') return { pendiente: '#9aa1ab', en_progreso: '#2457d6', en_revision: '#7e22ce', bloqueada: '#d1343a', completada: '#2f9e44' }[t.estado];
      return p.color;
    };

    let filas = `<div class="g-fila g-cabecera"><div class="g-etiqueta">Investigación / tarea</div>
      <div class="g-linea" style="width:${ancho}px"><div class="g-escala superior">${sup}</div><div class="g-escala">${inf}</div></div></div>`;

    proys.forEach((p) => {
      const ts = tareasDe(p.id).filter(filtraT).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin));
      const r = rangoProyecto(p.id); const av = avanceProyecto(p.id);
      const barraP = r.ini && r.fin ? `<div class="g-barra resumen" style="left:${x(r.ini)}px;width:${(dias(r.ini, r.fin) + 1) * dw}px;background:${p.color}" title="${esc(p.nombre)}: ${fmt(r.ini)} → ${fmt(r.fin)} · ${av}%"><div class="relleno" style="width:${av}%"></div></div>` : '';
      filas += `<div class="g-fila grupo"><div class="g-etiqueta" data-editp="${p.id}"><span class="punto" style="background:${p.color}"></span><span class="nombre">${esc(p.nombre)}</span><span class="muted">${av}%</span></div>
        <div class="g-linea" style="width:${ancho}px">${capaFondo}${barraP}</div></div>`;
      ts.forEach((t) => {
        const c = colorDe(t, p);
        const nombres = t.asignados.map((id) => (asistente(id) || {}).nombre).filter(Boolean).join(', ');
        const deps = t.dependencias.map((id) => (tarea(id) || {}).titulo).filter(Boolean).join(', ');
        const tip = `${t.titulo}\n${fmt(t.inicio)} → ${fmt(t.fin)} · ${t.avance}% · ${NOMBRE_ESTADO[t.estado]}${nombres ? '\nAsignada a: ' + nombres : ''}${deps ? '\nDepende de: ' + deps : ''}`;
        const elemento = t.hito
          ? `<div class="g-hito" data-tarea="${t.id}" style="left:${x(t.fin) + dw / 2 - 8}px;background:${c}" title="${esc(tip)}"></div>`
          : `<div class="g-barra ${estaVencida(t) ? 'vencida-g' : ''}" data-tarea="${t.id}" style="left:${x(t.inicio)}px;width:${Math.max(dw, (dias(t.inicio, t.fin) + 1) * dw)}px;background:${c}" title="${esc(tip)}"><div class="relleno" style="width:${t.avance}%"></div><span class="texto">${t.avance}%${nombres && dw * (dias(t.inicio, t.fin) + 1) > 90 ? ' · ' + esc(nombres) : ''}</span></div>`;
        filas += `<div class="g-fila"><div class="g-etiqueta" data-tarea="${t.id}" title="${esc(tip)}"><span class="nombre" style="padding-left:16px">${t.hito ? '◆ ' : ''}${esc(t.titulo)}</span>${avatares(t.asignados).includes('avatar') ? avatares(t.asignados) : ''}</div>
          <div class="g-linea" style="width:${ancho}px">${capaFondo}${elemento}</div></div>`;
      });
      if (!ts.length) filas += `<div class="g-fila"><div class="g-etiqueta muted" data-nuevap="${p.id}"><span class="nombre" style="padding-left:16px">+ Agregar tarea</span></div><div class="g-linea" style="width:${ancho}px">${capaFondo}</div></div>`;
    });
    cont.innerHTML = filas;
    $$('[data-tarea]', cont).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
    $$('[data-editp]', cont).forEach((e) => { e.onclick = () => editarProyecto(e.dataset.editp); });
    $$('[data-nuevap]', cont).forEach((e) => { e.onclick = () => editarTarea(null, { proyectoId: e.dataset.nuevap }); });
    const irHoy = () => { cont.scrollLeft = Math.max(0, hoyX - cont.clientWidth / 3); };
    $('#gHoy').onclick = irHoy; irHoy();
  }

  function vistaProyectos(v) {
    v.innerHTML = `<div class="barra"><h2 style="margin:0">Investigaciones</h2><span class="espacio"></span><button class="primario" id="nuevoP">+ Nueva investigación</button></div>
      <div class="grid">${datos.proyectos.map((p) => {
        const ts = tareasDe(p.id); const av = avanceProyecto(p.id); const r = rangoProyecto(p.id);
        const equipo = [...new Set(ts.flatMap((t) => t.asignados))];
        const ven = ts.filter(estaVencida).length;
        return `<div class="tarjeta" style="border-top:4px solid ${p.color}">
          <div class="fila-meta" style="margin-top:0"><span class="etiqueta-estado e-${p.estado === 'activa' ? 'en_progreso' : p.estado === 'finalizada' ? 'completada' : p.estado === 'pausada' ? 'bloqueada' : 'pendiente'}">${esc(NOMBRE_ESTADO_P[p.estado] || p.estado)}</span><span>${esc(p.codigo || '')}</span></div>
          <h3>${esc(p.nombre)}</h3>
          <p class="muted" style="margin-bottom:10px">${esc(p.descripcion || '')}</p>
          <div class="fila-meta"><span>Avance</span><span>${av}%</span></div>${barra(av, p.color)}
          <div class="fila-meta"><span>${fmt(r.ini)} → ${fmt(r.fin)}</span><span>${ts.filter((t) => t.estado === 'completada').length}/${ts.length} tareas${ven ? ` · <span class="vencida">${ven} vencidas</span>` : ''}</span></div>
          <div class="fila-meta"><span>${p.lider ? 'IP: ' + esc(p.lider) : ''}</span><span>${avatares(equipo)}</span></div>
          <div style="display:flex;gap:6px;margin-top:10px">
            <button class="chico" data-gantt="${p.id}">Ver Gantt</button>
            <button class="chico" data-vertareas="${p.id}">Ver tareas</button>
            <button class="chico" data-nuevat="${p.id}">+ Tarea</button>
            <span class="espacio"></span>
            <button class="chico" data-editp="${p.id}">Editar</button>
          </div></div>`;
      }).join('') || '<div class="tarjeta vacio">Aún no hay investigaciones.</div>'}</div>`;
    $('#nuevoP').onclick = () => editarProyecto();
    $$('[data-gantt]', v).forEach((e) => { e.onclick = () => { gantt.proyecto = e.dataset.gantt; irA('gantt'); }; });
    $$('[data-vertareas]', v).forEach((e) => { e.onclick = () => { filtros.proyecto = e.dataset.vertareas; filtros.asistente = ''; irA('tareas'); }; });
    $$('[data-nuevat]', v).forEach((e) => { e.onclick = () => editarTarea(null, { proyectoId: e.dataset.nuevat }); });
    $$('[data-editp]', v).forEach((e) => { e.onclick = () => editarProyecto(e.dataset.editp); });
  }

  function vistaEquipo(v) {
    v.innerHTML = `<div class="barra"><h2 style="margin:0">Equipo</h2><span class="espacio"></span><button class="primario" id="nuevoA">+ Agregar integrante</button></div>
      <div class="grid">${datos.asistentes.map((a) => {
        const ts = datos.tareas.filter((t) => t.asignados.includes(a.id));
        const abiertas = ts.filter((t) => t.estado !== 'completada').sort((x, y) => x.fin.localeCompare(y.fin));
        const ven = abiertas.filter(estaVencida).length;
        const proys = [...new Set(ts.map((t) => t.proyectoId))].map(proyecto).filter(Boolean);
        return `<div class="tarjeta">
          <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
            <span class="avatar" style="background:${a.color};width:38px;height:38px;font-size:14px;margin:0">${esc(iniciales(a.nombre))}</span>
            <div style="flex:1"><h3 style="margin:0">${esc(a.nombre)}</h3><p class="muted">${esc(a.rol || '')}${a.correo ? ' · ' + esc(a.correo) : ''}</p></div>
            <button class="chico" data-edita="${a.id}">Editar</button>
          </div>
          <div class="fila-meta"><span>${abiertas.length} abiertas · ${ts.length - abiertas.length} completadas</span>${ven ? `<span class="vencida">${ven} vencidas</span>` : ''}</div>
          <div class="fila-meta"><span>${proys.map((p) => `<span class="punto" style="background:${p.color}" title="${esc(p.nombre)}"></span>`).join('')}${proys.map((p) => esc(p.nombre)).join(', ')}</span></div>
          <ul class="lista-simple">${abiertas.slice(0, 6).map(filaTareaLista).join('') || '<p class="muted">Sin tareas abiertas.</p>'}</ul>
          ${abiertas.length > 6 ? `<button class="chico" data-asis="${a.id}">Ver las ${abiertas.length}</button>` : ''}
        </div>`;
      }).join('') || '<div class="tarjeta vacio">Agrega a tus asistentes para poder asignarles tareas.</div>'}</div>`;
    $('#nuevoA').onclick = () => editarAsistente();
    $$('[data-edita]', v).forEach((e) => { e.onclick = () => editarAsistente(e.dataset.edita); });
    enlazarComunes(v);
  }

  function irA(nombre) { vista = nombre; history.replaceState(null, '', '#' + nombre); render(); window.scrollTo(0, 0); }

  // ---------- Arranque ----------
  $$('#tabs button').forEach((b) => { b.onclick = () => irA(b.dataset.vista); });
  $('#btnGuardar').onclick = guardar;
  $('#btnAjustes').onclick = abrirAjustes;
  window.addEventListener('beforeunload', (e) => { if (sucio) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (sucio) guardar(); } });
  cargar();
})();
