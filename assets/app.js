/* Seguimiento de proyectos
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
  const TIPOS_PROYECTO = [['nota', 'Nota de política'], ['evaluacion', 'Evaluación'], ['dts', 'Documento Técnico de Soporte (DTS)'], ['diagnostico', 'Diagnóstico']];
  const NOMBRE_TIPO = Object.fromEntries(TIPOS_PROYECTO);
  const COLOR_TIPO = { nota: '#99059D', evaluacion: '#28277D', dts: '#C800C8', diagnostico: '#1A5182' };
  const chipTipo = (p) => (p.tipo ? `<span class="chip" style="--c:${COLOR_TIPO[p.tipo] || '#868e96'}">${esc(NOMBRE_TIPO[p.tipo] || p.tipo)}</span>` : '<span class="chip" style="--c:#868e96">Sin tipo</span>');
  // Lista de proyectos para un <select>, agrupada por tipo
  const opcionesProyectos = (sel, vacio) => (vacio !== undefined ? `<option value="">${esc(vacio)}</option>` : '') +
    [...TIPOS_PROYECTO, ['', 'Sin tipo']].map(([k, n]) => {
      const ps = datos.proyectos.filter((p) => (p.tipo || '') === k);
      return ps.length ? `<optgroup label="${esc(n)}">${ps.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</optgroup>` : '';
    }).join('');
  let filtroTipo = '';
  const COLORES = ['#28277D', '#99059D', '#C800C8', '#1A5182', '#5B4BA8', '#0f9d8a', '#d9480f', '#7e22ce', '#c2255c', '#2f9e44', '#e8590c', '#1c7ed6', '#5f3dc4', '#868e96'];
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
  const filtros = { proyecto: '', asistente: '', estado: '', hito: '', categoria: '', texto: '', modo: 'tabla', ocultarCompletadas: false, semana: false };
  const panelVista = { semana: false, avance: '' }; // lista de completadas en el panel
  const actual = { proyecto: '', sub: 'resumen' }; // proyecto abierto y su sección
  const gantt = { proyecto: '', asistente: '', escala: 'semana', colorPor: 'hito' };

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
  const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;
  const iniciales = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');

  const proyecto = (id) => datos.proyectos.find((p) => p.id === id);
  const asistente = (id) => datos.asistentes.find((a) => a.id === id);
  const tarea = (id) => datos.tareas.find((t) => t.id === id);
  const tareasDe = (pid) => datos.tareas.filter((t) => t.proyectoId === pid);
  // Las tareas pueden no tener fechas todavía
  const duracion = (t) => (t.inicio && t.fin ? Math.max(1, dias(t.inicio, t.fin) + 1) : 1);
  const porFin = (a, b) => (a.fin || '9999').localeCompare(b.fin || '9999');
  const estaVencida = (t) => t.estado !== 'completada' && t.fin && t.fin < hoyISO();

  function avanceProyecto(pid) {
    const ts = tareasDe(pid);
    if (!ts.length) return 0;
    const p = proyecto(pid);
    if (p && p.avanceBinario) return ts.every((t) => t.estado === 'completada') ? 100 : 0;
    let peso = 0, suma = 0;
    ts.forEach((t) => { const w = duracion(t); peso += w; suma += w * (t.avance || 0); });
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
    datos.proyectos.forEach((p) => {
      // Versiones anteriores usaban "fases"; se convierten en hitos con la fecha de fin de la fase
      if (p.fases && !p.hitos) p.hitos = p.fases.map((f) => ({ id: f.id, nombre: f.nombre, color: f.color, fecha: f.fin || '' }));
      delete p.fases;
      p.hitos = p.hitos || []; p.categorias = p.categorias || []; p.campos = p.campos || []; p.ficha = p.ficha || [];
      if (p.codigo) { p.ficha.unshift({ etiqueta: 'Código / financiación', valor: p.codigo }); delete p.codigo; }
    });
    datos.tareas.forEach((t) => {
      t.valores = t.valores || {}; if (t.faseId && !t.hitoId) t.hitoId = t.faseId; delete t.faseId; delete t.hito; t.hitoId = t.hitoId || ''; t.categoriaId = t.categoriaId || '';
      t.asignados = t.asignados || []; t.dependencias = t.dependencias || []; t.comentarios = t.comentarios || [];
      t.avance = Number(t.avance) || 0; t.estado = t.estado || 'pendiente';
      t.inicio = t.inicio || ''; t.fin = t.fin || '';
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
  function abrirModal({ titulo, cuerpo, alGuardar, alEliminar, alAbrir, textoAceptar = 'Guardar', ancho = false }) {
    const m = $('#modal');
    m.classList.toggle('ancho', ancho);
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

  // ---------- Estructura propia de cada proyecto ----------
  const TIPOS_CAMPO = [['texto', 'Texto'], ['numero', 'Número'], ['fecha', 'Fecha'], ['lista', 'Lista de opciones'], ['casilla', 'Sí / no'], ['enlace', 'Enlace (URL)']];
  const hitoDe = (p, id) => (p && p.hitos || []).find((h) => h.id === id);
  const hitosOrdenados = (p) => [...p.hitos].sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'));
  // Un hito se cumple cuando todas sus tareas están completadas
  function estadoHito(p, h) {
    const tf = tareasDe(p.id).filter((t) => t.hitoId === h.id);
    const hechas = tf.filter((t) => t.estado === 'completada').length;
    let w = 0, sm = 0; tf.forEach((t) => { const d = duracion(t); w += d; sm += d * t.avance; });
    const avance = w ? Math.round(sm / w) : 0;
    const cumplido = tf.length > 0 && hechas === tf.length;
    const faltan = h.fecha ? dias(hoyISO(), h.fecha) : null;
    const vencido = !cumplido && faltan !== null && faltan < 0;
    const [texto, clase] = cumplido ? ['Cumplido', 'completada'] : vencido ? ['Vencido', 'bloqueada'] : !tf.length ? ['Sin tareas', 'pendiente'] : avance > 0 ? ['En curso', 'en_progreso'] : ['Pendiente', 'pendiente'];
    return { n: tf.length, hechas, avance, cumplido, vencido, faltan, texto, etiqueta: `<span class="etiqueta-estado e-${clase}">${texto}</span>` };
  }
  const categoria = (p, id) => (p && p.categorias || []).find((c) => c.id === id);
  const chip = (txt, color) => `<span class="chip" style="--c:${color || '#868e96'}">${esc(txt)}</span>`;
  function chipsTarea(t) {
    const p = proyecto(t.proyectoId); const f = hitoDe(p, t.hitoId); const c = categoria(p, t.categoriaId);
    return (f ? chip('◆ ' + f.nombre, f.color || p.color) : '') + (c ? chip(c.nombre, c.color) : '');
  }
  function valorCampoHtml(campo, v) {
    if (v === undefined || v === null || v === '') return '<span class="muted">—</span>';
    if (campo.tipo === 'casilla') return v ? 'Sí' : 'No';
    if (campo.tipo === 'fecha') return fmt(v);
    if (campo.tipo === 'enlace') return /^https?:\/\//i.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Abrir ↗</a>` : esc(v);
    return esc(v);
  }
  function inputCampo(campo, v) {
    const n = 'cf_' + campo.id;
    switch (campo.tipo) {
      case 'numero': return `<input type="number" step="any" name="${n}" value="${esc(v ?? '')}">`;
      case 'fecha': return `<input type="date" name="${n}" value="${esc(v ?? '')}">`;
      case 'enlace': return `<input type="url" name="${n}" value="${esc(v ?? '')}" placeholder="https://…">`;
      case 'casilla': return `<div class="casillas"><label><input type="checkbox" name="${n}" ${v ? 'checked' : ''}>Sí</label></div>`;
      case 'lista': return `<select name="${n}">${opciones((campo.opciones || []).map((o) => [o, o]), v, '—')}</select>`;
      default: return `<input name="${n}" value="${esc(v ?? '')}">`;
    }
  }
  function leerCampo(c, campo) {
    const e = c.querySelector(`[name="cf_${campo.id}"]`); if (!e) return undefined;
    if (campo.tipo === 'casilla') return e.checked;
    if (campo.tipo === 'numero') return e.value === '' ? '' : Number(e.value);
    return e.value.trim();
  }

  /* Editor de listas dentro de un formulario: filas con entradas, subir/bajar y quitar. */
  function editorLista(cont, items, columnas, nuevo, textoAgregar) {
    const dibujar = () => {
      cont.innerHTML = `${items.map((it, i) => `<div class="ed-fila">${columnas.map((col) => {
        const v = it[col.k] ?? '';
        if (col.tipo === 'color') return `<input type="color" data-i="${i}" data-k="${col.k}" value="${esc(v)}" class="ed-color">`;
        if (col.tipo === 'select') return `<select data-i="${i}" data-k="${col.k}" style="flex:${col.flex || 1}">${opciones(col.opciones, v)}</select>`;
        if (col.tipo === 'date') return `<input type="date" data-i="${i}" data-k="${col.k}" value="${esc(v)}" title="${esc(col.ph || '')}" style="flex:${col.flex || 1}">`;
        if (col.tipo === 'check') return `<label class="ed-check" title="${esc(col.ph)}"><input type="checkbox" data-i="${i}" data-k="${col.k}" ${v ? 'checked' : ''}>${esc(col.ph)}</label>`;
        const oculto = col.siTipo && it.tipo !== col.siTipo;
        return `<input data-i="${i}" data-k="${col.k}" value="${esc(Array.isArray(v) ? v.join(', ') : v)}" placeholder="${esc(col.ph || '')}" style="flex:${col.flex || 1};${oculto ? 'display:none' : ''}">`;
      }).join('')}
        <button type="button" class="chico" data-sube="${i}" title="Subir" ${i ? '' : 'disabled'}>↑</button>
        <button type="button" class="chico" data-baja="${i}" title="Bajar" ${i < items.length - 1 ? '' : 'disabled'}>↓</button>
        <button type="button" class="chico peligro" data-quita="${i}" title="Quitar">✕</button></div>`).join('')}
        <button type="button" class="chico" data-agrega>+ ${esc(textoAgregar)}</button>`;
      $$('[data-k]', cont).forEach((e) => {
        const ev = e.type === 'checkbox' || e.tagName === 'SELECT' ? 'change' : 'input';
        e.addEventListener(ev, () => {
          const it = items[+e.dataset.i];
          it[e.dataset.k] = e.type === 'checkbox' ? e.checked : e.value;
          if (e.dataset.k === 'tipo') dibujar();
        });
      });
      $$('[data-sube]', cont).forEach((b) => { b.onclick = () => { const i = +b.dataset.sube; [items[i - 1], items[i]] = [items[i], items[i - 1]]; dibujar(); }; });
      $$('[data-baja]', cont).forEach((b) => { b.onclick = () => { const i = +b.dataset.baja; [items[i + 1], items[i]] = [items[i], items[i + 1]]; dibujar(); }; });
      $$('[data-quita]', cont).forEach((b) => { b.onclick = () => { items.splice(+b.dataset.quita, 1); dibujar(); }; });
      $('[data-agrega]', cont).onclick = () => { items.push(nuevo()); dibujar(); const ins = $$('.ed-fila', cont).pop(); if (ins) ins.querySelector('input:not([type=color])').focus(); };
    };
    dibujar();
  }

  // ---------- Formularios ----------
  function editarTarea(id, preset = {}) {
    const nueva = !id;
    const t = nueva ? Object.assign({
      id: uid('t'), proyectoId: filtros.proyecto || gantt.proyecto || (datos.proyectos[0] || {}).id || '', titulo: '', descripcion: '',
      asignados: [], inicio: hoyISO(), fin: sumar(hoyISO(), 7), avance: 0, estado: 'pendiente', prioridad: 'media',
      dependencias: [], comentarios: [], hitoId: '', categoriaId: '', valores: {},
    }, preset) : tarea(id);
    if (!datos.proyectos.length) { toast('Primero crea un proyecto.'); return; }

    const depsHtml = (pid) => {
      const otras = tareasDe(pid).filter((x) => x.id !== t.id);
      return otras.length ? `<div class="casillas">${otras.map((x) => `<label><input type="checkbox" name="dependencias" value="${x.id}" ${t.dependencias.includes(x.id) ? 'checked' : ''}>${esc(x.titulo)}</label>`).join('')}</div>` : '<span class="muted">No hay otras tareas en este proyecto.</span>';
    };
    // Hito, categoría y campos propios del proyecto elegido
    const extraHtml = (pid) => {
      const p = proyecto(pid) || {};
      const partes = [];
      if ((p.hitos || []).length) partes.push(campo('Hito al que aporta', `<select name="hitoId">${opciones(hitosOrdenados(p).map((h) => [h.id, h.nombre + (h.fecha ? ' · ' + fmtCorto(h.fecha) : '')]), t.hitoId, 'Sin hito')}</select>`));
      if ((p.categorias || []).length) partes.push(campo('Categoría', `<select name="categoriaId">${opciones(p.categorias.map((c) => [c.id, c.nombre]), t.categoriaId, 'Sin categoría')}</select>`));
      (p.campos || []).forEach((cf) => partes.push(campo(esc(cf.nombre), inputCampo(cf, t.valores[cf.id]))));
      return partes.join('');
    };
    const cuerpo = [
      campo('Título', `<input name="titulo" required value="${esc(t.titulo)}">`, true),
      campo('Proyecto', `<select name="proyectoId">${opciones(datos.proyectos.map((p) => [p.id, p.nombre]), t.proyectoId)}</select>`),
      campo('Estado', `<select name="estado">${opciones(ESTADOS, t.estado)}</select>`),
      `<div class="completo sub-grid" id="extraCont">${extraHtml(t.proyectoId)}</div>`,
      campo('Asignada a', datos.asistentes.length ? `<div class="casillas">${datos.asistentes.map((a) => `<label><input type="checkbox" name="asignados" value="${a.id}" ${t.asignados.includes(a.id) ? 'checked' : ''}><span class="punto" style="background:${a.color}"></span>${esc(a.nombre)}</label>`).join('')}</div>` : '<span class="muted">Agrega asistentes en la pestaña Equipo.</span>', true),
      campo('Comentarios y seguimiento', `<div>${t.comentarios.map((c) => `<div class="comentario"><div class="autor">${esc(c.autor || 'Anónimo')} · ${fmt(c.fecha)}</div>${esc(c.texto)}</div>`).join('') || '<p class="muted">Sin comentarios aún.</p>'}</div><textarea name="nuevoComentario" placeholder="Agregar un comentario de avance…"></textarea>`, true),
      campo('Inicio', `<input type="date" name="inicio" value="${t.inicio}">`),
      campo('Fin', `<input type="date" name="fin" value="${t.fin}">`),
      campo('Avance: <span id="avVal">' + t.avance + '%</span>', `<input type="range" name="avance" min="0" max="100" step="5" value="${t.avance}">`),
      campo('Prioridad', `<select name="prioridad">${opciones(PRIORIDADES, t.prioridad)}</select>`),
      campo('Depende de', `<div id="depsCont">${depsHtml(t.proyectoId)}</div>`, true),
      campo('Descripción', `<textarea name="descripcion">${esc(t.descripcion)}</textarea>`, true),
    ].join('');

    abrirModal({
      titulo: nueva ? 'Nueva tarea' : 'Editar tarea',
      cuerpo,
      alAbrir: (c) => {
        const r = c.querySelector('[name="avance"]');
        r.oninput = () => { $('#avVal').textContent = r.value + '%'; };
        c.querySelector('[name="proyectoId"]').onchange = (e) => { $('#depsCont').innerHTML = depsHtml(e.target.value); $('#extraCont').innerHTML = extraHtml(e.target.value); };
        c.querySelector('[name="titulo"]').focus();
      },
      alGuardar: (c) => {
        const inicio = val(c, 'inicio'), fin = val(c, 'fin');
        if (inicio && fin && fin < inicio) { toast('La fecha de fin no puede ser anterior al inicio.'); return false; }
        const antes = t.estado;
        const pid = val(c, 'proyectoId'); const p = proyecto(pid) || {};
        const valores = {};
        (p.campos || []).forEach((cf) => { const v = leerCampo(c, cf); if (v !== undefined && v !== '' && v !== false) valores[cf.id] = v; });
        Object.assign(t, {
          titulo: val(c, 'titulo'), proyectoId: pid, estado: val(c, 'estado'),
          hitoId: val(c, 'hitoId'), categoriaId: val(c, 'categoriaId'), valores,
          asignados: marcados(c, 'asignados'), inicio, fin, avance: Number(val(c, 'avance')),
          prioridad: val(c, 'prioridad'),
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

  const ICONO_COM = '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H6l-3 3v-3H2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const botonComentarios = (t) => `<button type="button" class="chico btn-com" data-com="${t.id}" title="Ver y agregar comentarios">${ICONO_COM} ${t.comentarios.length ? 'Comentarios (' + t.comentarios.length + ')' : 'Comentar'}</button>`;

  /* Comentario rápido sobre una tarea. Sin id, deja elegir la tarea del proyecto pid. */
  function comentarTarea(id, pid) {
    const t = id ? tarea(id) : null;
    const opcionesT = pid ? tareasDe(pid).map((x) => [x.id, x.titulo]) : [];
    if (!t && !opcionesT.length) { toast('Este proyecto aún no tiene tareas.'); return; }
    const lista = (tt) => tt.comentarios.map((c) => `<div class="comentario"><div class="autor">${esc(c.autor || 'Anónimo')} · ${fmt(c.fecha)}</div>${esc(c.texto)}</div>`).join('') || '<p class="muted">Sin comentarios aún.</p>';
    abrirModal({
      titulo: t ? 'Comentarios · ' + t.titulo : 'Agregar comentario',
      textoAceptar: 'Agregar comentario',
      cuerpo: (t ? '' : campo('Tarea', `<select name="tareaCom">${opciones(opcionesT, opcionesT[0][0])}</select>`, true)) +
        `<div class="completo" id="listaCom">${lista(t || tarea(opcionesT[0][0]))}</div>` +
        campo('Nuevo comentario' + (config.usuario ? ` (como ${esc(config.usuario)})` : ' <span class="muted">(pon tu nombre en ⚙ Ajustes)</span>'), `<textarea name="nuevoComentario" required placeholder="¿Qué avance hubo, qué falta, qué bloquea?"></textarea>`, true),
      alAbrir: (c) => {
        const sel = c.querySelector('[name="tareaCom"]');
        if (sel) sel.onchange = () => { $('#listaCom').innerHTML = lista(tarea(sel.value)); };
        c.querySelector('[name="nuevoComentario"]').focus();
      },
      alGuardar: (c) => {
        const tt = t || tarea(val(c, 'tareaCom')); const texto = val(c, 'nuevoComentario');
        if (!texto) return false;
        tt.comentarios.push({ autor: config.usuario || 'Anónimo', fecha: hoyISO(), texto });
        cambio(); toast('Comentario agregado. Recuerda guardar en GitHub.');
      },
    });
  }
  const enlazarComentarios = (cont) => $$('[data-com]', cont).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); comentarTarea(b.dataset.com); }; });

  function editarProyecto(id) {
    const nueva = !id;
    const p = nueva ? { id: uid('p'), tipo: filtroTipo && filtroTipo !== '_sin' ? filtroTipo : '', nombre: '', descripcion: '', lider: config.usuario || '', inicio: hoyISO(), fin: sumar(hoyISO(), 180), estado: 'activa', color: COLORES[datos.proyectos.length % COLORES.length], hitos: [], categorias: [], campos: [], ficha: [] } : proyecto(id);
    // Copias de trabajo: solo se aplican al guardar
    const copia = (arr) => JSON.parse(JSON.stringify(arr || []));
    let fases = copia(p.hitos), categorias = copia(p.categorias), campos = copia(p.campos), ficha = copia(p.ficha);
    campos.forEach((cf) => { cf.opciones = (cf.opciones || []).join(', '); });
    const otros = datos.proyectos.filter((x) => x.id !== p.id && ((x.hitos || []).length || (x.categorias || []).length || (x.campos || []).length || (x.ficha || []).length));

    abrirModal({
      titulo: nueva ? 'Nuevo proyecto' : 'Editar proyecto',
      ancho: true,
      cuerpo: [
        campo('Nombre', `<input name="nombre" required value="${esc(p.nombre)}">`, true),
        campo('Investigador(a) principal', `<input name="lider" value="${esc(p.lider)}">`),
        campo('Tipo de proyecto', `<select name="tipo">${opciones(TIPOS_PROYECTO, p.tipo || '', 'Sin tipo')}</select>`),
        campo('Estado', `<select name="estado">${opciones(ESTADOS_PROYECTO, p.estado)}</select>`),
        campo('Inicio', `<input type="date" name="inicio" value="${p.inicio || ''}">`),
        campo('Fin previsto', `<input type="date" name="fin" value="${p.fin || ''}">`),
        campo('Color', `<input type="color" name="color" value="${p.color}">`),
        campo('Cálculo del avance', `<div class="casillas"><label><input type="checkbox" name="avanceBinario" ${p.avanceBinario ? 'checked' : ''}>Todo o nada: 100% solo si todas las tareas están completadas, 0% si no</label></div>`),
        campo('Documento (PDF)', `<input name="documento" placeholder="documentos/archivo.pdf o enlace https://…" value="${esc(p.documento || '')}">`),
        otros.length ? campo('Copiar estructura de otro proyecto', `<div style="display:flex;gap:6px"><select id="copiarDe">${opciones(otros.map((x) => [x.id, x.nombre]), '', '—')}</select><button type="button" id="btnCopiar">Copiar</button></div>`) : '<div></div>',
        campo('Descripción / objetivo', `<textarea name="descripcion">${esc(p.descripcion)}</textarea>`, true),
        `<div class="completo seccion-form"><h3>Ficha del proyecto</h3><p class="ayuda">Datos libres que quieras registrar: financiador, código, aval ético, convocatoria, enlaces…</p><div id="edFicha"></div></div>`,
        `<div class="completo seccion-form"><h3>Hitos</h3><p class="ayuda">Entregas o logros clave con su fecha (por ejemplo: Aval ético, Datos recolectados, Artículo enviado). Cada tarea se asigna al hito al que aporta; el Gantt agrupa las tareas por hito y el hito se cumple cuando todas sus tareas están completadas.</p><div id="edFases"></div></div>`,
        `<div class="completo seccion-form"><h3>Categorías de tarea</h3><p class="ayuda">Por ejemplo: Entregable, Trabajo de campo, Escritura, Administrativo.</p><div id="edCategorias"></div></div>`,
        `<div class="completo seccion-form"><h3>Campos personalizados de las tareas</h3><p class="ayuda">Información extra que se pide en cada tarea de este proyecto. Para "Lista de opciones", escribe las opciones separadas por comas. Marca "En lista" para verlo como columna.</p><div id="edCampos"></div></div>`,
      ].join(''),
      alAbrir: (c) => {
        const montar = () => {
          editorLista($('#edFicha', c), ficha, [{ k: 'etiqueta', ph: 'Dato (p. ej. Financiador)' }, { k: 'valor', ph: 'Valor', flex: 2 }], () => ({ etiqueta: '', valor: '' }), 'Agregar dato');
          editorLista($('#edFases', c), fases, [{ k: 'color', tipo: 'color' }, { k: 'nombre', ph: 'Nombre del hito', flex: 2 }, { k: 'fecha', tipo: 'date', ph: 'Fecha del hito' }], () => ({ id: uid('h'), nombre: '', color: p.color || '#2457d6', fecha: '' }), 'Agregar hito');
          editorLista($('#edCategorias', c), categorias, [{ k: 'color', tipo: 'color' }, { k: 'nombre', ph: 'Nombre de la categoría', flex: 2 }], () => ({ id: uid('c'), nombre: '', color: COLORES[categorias.length % COLORES.length] }), 'Agregar categoría');
          editorLista($('#edCampos', c), campos, [{ k: 'nombre', ph: 'Nombre del campo', flex: 2 }, { k: 'tipo', tipo: 'select', opciones: TIPOS_CAMPO }, { k: 'opciones', ph: 'Opción 1, opción 2…', flex: 2, siTipo: 'lista' }, { k: 'enTabla', tipo: 'check', ph: 'En lista' }], () => ({ id: uid('cf'), nombre: '', tipo: 'texto', opciones: '', enTabla: false }), 'Agregar campo');
        };
        montar();
        const bc = $('#btnCopiar', c);
        if (bc) bc.onclick = () => {
          const o = proyecto($('#copiarDe', c).value); if (!o) return;
          const nuevosIds = (arr, pre) => copia(arr).map((x) => Object.assign(x, { id: uid(pre) }));
          fases = nuevosIds(o.hitos, 'h').map((h) => Object.assign(h, { fecha: '' }));
          categorias = nuevosIds(o.categorias, 'c');
          campos = nuevosIds(o.campos, 'cf'); campos.forEach((cf) => { cf.opciones = (cf.opciones || []).join(', '); });
          ficha = copia(o.ficha).map((f) => ({ etiqueta: f.etiqueta, valor: '' }));
          montar(); toast('Estructura copiada. Revisa y guarda.');
        };
        c.querySelector('[name="nombre"]').focus();
      },
      alGuardar: (c) => {
        Object.assign(p, { nombre: val(c, 'nombre'), tipo: val(c, 'tipo'), lider: val(c, 'lider'), estado: val(c, 'estado'), inicio: val(c, 'inicio'), fin: val(c, 'fin'), color: val(c, 'color'), descripcion: val(c, 'descripcion'), documento: val(c, 'documento'), avanceBinario: !!$('[name="avanceBinario"]', c).checked });
        p.ficha = ficha.filter((f) => f.etiqueta.trim() || f.valor.trim()).map((f) => ({ etiqueta: f.etiqueta.trim(), valor: f.valor.trim() }));
        p.hitos = fases.filter((h) => h.nombre.trim()).map((h) => ({ id: h.id, nombre: h.nombre.trim(), color: h.color, fecha: h.fecha || '' }));
        p.categorias = categorias.filter((x) => x.nombre.trim()).map((x) => ({ id: x.id, nombre: x.nombre.trim(), color: x.color }));
        p.campos = campos.filter((x) => x.nombre.trim()).map((x) => ({ id: x.id, nombre: x.nombre.trim(), tipo: x.tipo, enTabla: !!x.enTabla, opciones: x.tipo === 'lista' ? String(x.opciones || '').split(',').map((s) => s.trim()).filter(Boolean) : [] }));
        delete p.codigo;
        if (nueva) datos.proyectos.push(p);
        // Limpiar referencias a hitos/categorías/campos que ya no existen
        tareasDe(p.id).forEach((t) => {
          if (t.hitoId && !hitoDe(p, t.hitoId)) t.hitoId = '';
          if (t.categoriaId && !categoria(p, t.categoriaId)) t.categoriaId = '';
          Object.keys(t.valores).forEach((k) => { if (!p.campos.some((cf) => cf.id === k)) delete t.valores[k]; });
        });
        cambio();
      },
      alEliminar: nueva ? null : () => {
        const n = tareasDe(p.id).length;
        if (n && !confirm(`Este proyecto tiene ${n} tareas que también se eliminarán. ¿Continuar?`)) return;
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
  const VISTAS = { panel: vistaPanel, proyecto: vistaProyecto, proyectos: vistaProyectos, equipo: vistaEquipo };
  function render() {
    if (!VISTAS[vista]) vista = 'panel';
    $$('#tabs button').forEach((b) => b.classList.toggle('activa', b.dataset.vista === vista || (vista === 'proyecto' && b.dataset.vista === 'proyectos')));
    VISTAS[vista]($('#vista'));
  }

  // Abre un proyecto en una de sus secciones: resumen, tareas o gantt
  function abrirProyecto(id, sub = 'resumen', filtrosExtra = {}) {
    if (actual.proyecto !== id) Object.assign(filtros, { asistente: '', hito: '', categoria: '', estado: '', texto: '' });
    actual.proyecto = id; actual.sub = sub;
    Object.assign(filtros, filtrosExtra);
    irA('proyecto');
  }

  function vistaProyecto(v) {
    const p = proyecto(actual.proyecto) || datos.proyectos[0];
    if (!p) { irA('proyectos'); return; }
    actual.proyecto = filtros.proyecto = gantt.proyecto = p.id;
    const subs = [['resumen', 'Resumen'], ['tareas', 'Tareas'], ['gantt', 'Gantt']];
    v.innerHTML = `
      <div class="barra proyecto-barra">
        <button id="pVolver">← Proyectos</button>
        <select id="pSel" class="sel-proyecto" style="width:auto">${opcionesProyectos(p.id)}</select>
        <div class="subtabs">${subs.map(([k, n]) => `<button data-sub="${k}" class="${actual.sub === k ? 'activa' : ''}">${n}</button>`).join('')}</div>
      </div>
      <div id="subvista"></div>`;
    $('#pVolver').onclick = () => irA('proyectos');
    $('#pSel').onchange = (e) => abrirProyecto(e.target.value, actual.sub);
    $$('[data-sub]', v).forEach((b) => { b.onclick = () => { actual.sub = b.dataset.sub; render(); }; });
    const sv = $('#subvista');
    if (actual.sub === 'tareas') vistaTareas(sv);
    else if (actual.sub === 'gantt') vistaGantt(sv);
    else resumenProyecto(sv, p);
  }

  function filaTareaLista(t) {
    const p = proyecto(t.proyectoId) || {};
    return `<li data-tarea="${t.id}"><span class="punto" style="background:${p.color || '#999'}"></span>
      <span style="flex:1">${esc(t.titulo)} <span class="muted">· ${esc(p.nombre || '')}</span></span>
      ${avatares(t.asignados)}<span class="${estaVencida(t) ? 'vencida' : 'muted'}" style="min-width:70px;text-align:right">${fmtCorto(t.fin)}</span></li>`;
  }

  // Avance que debería llevar un proyecto según el calendario de sus tareas
  function avanceEsperado(pid) {
    const ts = tareasDe(pid).filter((t) => t.inicio && t.fin); if (!ts.length) return 0;
    const hoy = hoyISO(); let peso = 0, suma = 0;
    ts.forEach((t) => {
      const dur = Math.max(1, dias(t.inicio, t.fin) + 1); peso += dur;
      suma += dur * Math.min(100, Math.max(0, ((dias(t.inicio, hoy) + 1) / dur) * 100));
    });
    return Math.round(suma / peso);
  }

  function barrasConteo(filas) {
    const max = Math.max(1, ...filas.map((f) => f.n));
    return filas.map((f) => `<div class="conteo"><span class="conteo-nombre">${f.etiqueta}</span><div class="conteo-barra"><span style="width:${(f.n / max) * 100}%;background:${f.color}"></span></div><span class="conteo-n">${f.n}</span></div>`).join('');
  }

  function resumenProyecto(v, p) {
    const hoy = hoyISO(), en14 = sumar(hoy, 14);
    const ts = tareasDe(p.id);
    const abiertas = ts.filter((t) => t.estado !== 'completada');
    const vencidas = abiertas.filter(estaVencida).sort(porFin);
    const proximas = abiertas.filter((t) => t.fin >= hoy && t.fin <= en14).sort(porFin);
    const av = avanceProyecto(p.id), esp = avanceEsperado(p.id), dif = av - esp;
    const r = rangoProyecto(p.id); const finP = p.fin || r.fin;
    const restan = finP ? dias(hoy, finP) : null;
    const ritmo = !ts.length ? ['Sin tareas', 'muted'] : !ts.some((t) => t.inicio && t.fin) ? ['Faltan fechas en las tareas', 'muted'] : dif >= -5 ? ['Al día', 'ok'] : dif >= -15 ? [`Algo atrasado (${dif} pts)`, 'alerta'] : [`Atrasado (${dif} pts)`, 'vencida'];
    const equipo = datos.asistentes.map((a) => {
      const mias = ts.filter((t) => t.asignados.includes(a.id)); if (!mias.length) return null;
      const ab = mias.filter((t) => t.estado !== 'completada');
      return { a, total: mias.length, abiertas: ab.length, vencidas: ab.filter(estaVencida).length, avance: Math.round(mias.reduce((s2, t) => s2 + t.avance, 0) / mias.length) };
    }).filter(Boolean);
    const sinAsignar = abiertas.filter((t) => !t.asignados.length).length;
    const comentarios = ts.flatMap((t) => t.comentarios.map((c) => ({ ...c, t }))).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
    const colEstado = { pendiente: '#9aa1ab', en_progreso: '#2457d6', en_revision: '#7e22ce', bloqueada: '#d1343a', completada: '#2f9e44' };

    v.insertAdjacentHTML('beforeend', `
      <div class="tarjeta resumen-cab" style="border-top:5px solid ${p.color}">
        <div style="flex:1;min-width:260px">
          <div class="fila-meta" style="margin-top:0"><span class="etiqueta-estado e-${p.estado === 'activa' ? 'en_progreso' : p.estado === 'finalizada' ? 'completada' : p.estado === 'pausada' ? 'bloqueada' : 'pendiente'}">${esc(NOMBRE_ESTADO_P[p.estado] || p.estado)}</span></div>
          <h2 style="margin:6px 0 4px">${esc(p.nombre)}</h2><div style="margin-bottom:6px">${chipTipo(p)}</div>
          <p class="muted">${p.lider ? 'IP: ' + esc(p.lider) + ' · ' : ''}${fmt(r.ini)} → ${fmt(finP)}${restan !== null ? ` · ${restan >= 0 ? plural(restan, 'día') + ' restantes' : '<span class="vencida">terminó hace ' + plural(-restan, 'día') + '</span>'}` : ''}</p>
          ${p.descripcion ? `<p style="margin:10px 0 0">${esc(p.descripcion)}</p>` : ''}
        </div>
        <div class="resumen-botones">
          ${botonDocumento(p)}<button data-rgantt>Ver Gantt</button><button data-rtareas>Ver tareas</button><button data-rnueva>+ Tarea</button><button data-reditar>Editar proyecto</button>
        </div>
      </div>
      <div class="kpis">
        <div class="tarjeta kpi"><div class="valor">${av}%</div><div class="etiqueta">Avance real</div>${barra(av, p.color)}</div>
        <div class="tarjeta kpi"><div class="valor">${esp}%</div><div class="etiqueta">Avance esperado a hoy</div><div class="${ritmo[1]}" style="font-size:13px;font-weight:600;margin-top:4px">${ritmo[0]}</div></div>
        <div class="tarjeta kpi"><div class="valor">${ts.length - abiertas.length}/${ts.length}</div><div class="etiqueta">Tareas completadas</div></div>
        <div class="tarjeta kpi"><div class="valor ${vencidas.length ? 'vencida' : ''}">${vencidas.length}</div><div class="etiqueta">Tareas vencidas</div></div>
        <div class="tarjeta kpi"><div class="valor">${abiertas.filter((t) => t.estado === 'bloqueada').length}</div><div class="etiqueta">Bloqueadas</div></div>
      </div>
      <div class="grid">
        <div class="tarjeta"><h3>Hitos</h3>${p.hitos.length ? hitosOrdenados(p).map((h) => {
          const e = estadoHito(p, h);
          return `<div class="hito-fila" data-ghito="${h.id}"><div class="fila-meta"><span style="color:var(--texto);font-weight:600"><span style="color:${e.cumplido ? 'var(--ok)' : h.color}">◆</span> ${esc(h.nombre)}</span>${e.etiqueta}</div>${barra(e.avance, h.color)}<div class="fila-meta"><span>${h.fecha ? fmt(h.fecha) : 'Sin fecha'}${e.faltan !== null && !e.cumplido && e.faltan >= 0 ? ' · en ' + plural(e.faltan, 'día') : ''}</span><span>${e.n ? `${e.hechas}/${plural(e.n, 'tarea')} · ${e.avance}%` : 'sin tareas'}</span></div></div>`;
        }).join('') : '<p class="muted">Este proyecto no tiene hitos. Agrégalos en "Editar proyecto".</p>'}</div>
        <div class="tarjeta"><h3>Vencidas</h3><ul class="lista-simple">${vencidas.map(filaTareaLista).join('') || '<p class="muted">Nada vencido.</p>'}</ul></div>
        <div class="tarjeta"><h3>Vencen en los próximos 14 días</h3><ul class="lista-simple">${proximas.map(filaTareaLista).join('') || '<p class="muted">Sin entregas próximas.</p>'}</ul></div>
        <div class="tarjeta"><h3>Equipo del proyecto</h3>
          ${equipo.map((e) => `<div style="margin-bottom:10px;cursor:pointer" data-asis="${e.a.id}"><div class="fila-meta" style="color:var(--texto)"><span><span class="punto" style="background:${e.a.color}"></span>${esc(e.a.nombre)}</span><span>${plural(e.abiertas, "abierta")}${e.vencidas ? ` · <span class="vencida">${plural(e.vencidas, 'vencida')}</span>` : ''}</span></div>${barra(e.avance, e.a.color)}</div>`).join('') || '<p class="muted">Nadie tiene tareas asignadas aún.</p>'}
          ${sinAsignar ? `<p class="alerta" style="margin:8px 0 0;font-size:13px">${plural(sinAsignar, 'tarea abierta')} sin asignar</p>` : ''}
        </div>
        <div class="tarjeta"><h3>Tareas por estado</h3>${barrasConteo(ESTADOS.map(([e, n]) => ({ etiqueta: n, n: ts.filter((t) => t.estado === e).length, color: colEstado[e] })))}
          ${p.categorias.length ? `<h3 style="margin-top:16px">Por categoría</h3>${barrasConteo([...p.categorias.map((c) => ({ etiqueta: esc(c.nombre), n: ts.filter((t) => t.categoriaId === c.id).length, color: c.color })), { etiqueta: 'Sin categoría', n: ts.filter((t) => !categoria(p, t.categoriaId)).length, color: '#c4cad4' }])}` : ''}
        </div>
        ${p.ficha.length ? `<div class="tarjeta"><h3>Ficha</h3><dl class="ficha-p" style="margin:0">${p.ficha.map((f) => `<dt>${esc(f.etiqueta)}</dt><dd>${/^https?:\/\//i.test(f.valor) ? `<a href="${esc(f.valor)}" target="_blank" rel="noopener">${esc(f.valor)}</a>` : esc(f.valor) || '—'}</dd>`).join('')}</dl></div>` : ''}
        <div class="tarjeta"><h3 style="display:flex;justify-content:space-between;align-items:center">Comentarios recientes <button class="chico primario" data-comnuevo>+ Agregar comentario</button></h3>${comentarios.map((c) => `<div class="comentario" style="cursor:pointer" data-tarea="${c.t.id}"><div class="autor">${esc(c.autor || 'Anónimo')} · ${fmt(c.fecha)} · <span class="muted">${esc(c.t.titulo)}</span></div>${esc(c.texto)}</div>`).join('') || '<p class="muted">Aún no hay comentarios en las tareas.</p>'}</div>
      </div>`);
    $('[data-rgantt]', v).onclick = () => abrirProyecto(p.id, 'gantt');
    $('[data-rtareas]', v).onclick = () => abrirProyecto(p.id, 'tareas', { asistente: '', hito: '', categoria: '' });
    $('[data-rnueva]', v).onclick = () => editarTarea(null, { proyectoId: p.id });
    $('[data-reditar]', v).onclick = () => editarProyecto(p.id);
    $('[data-comnuevo]', v).onclick = () => comentarTarea(null, p.id);
    $$('[data-tarea]', v).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
    $$('[data-ghito]', v).forEach((e) => { e.onclick = () => abrirProyecto(p.id, 'tareas', { asistente: '', hito: e.dataset.ghito, categoria: '' }); });
    $$('[data-asis]', v).forEach((e) => { e.onclick = () => abrirProyecto(p.id, 'tareas', { asistente: e.dataset.asis, hito: '', categoria: '' }); });
  }

  const terminado = (p) => p.estado === 'finalizada' || (tareasDe(p.id).length > 0 && tareasDe(p.id).every((t) => t.estado === 'completada'));
  const enCurso = (p) => !terminado(p) && p.estado !== 'cancelada';

  function vistaPanel(v) {
    const hoy = hoyISO(), hace7 = sumar(hoy, -7);
    const completadasSemana = datos.tareas.filter((t) => t.completadaEl && t.completadaEl >= hace7).length;
    const todos = datos.proyectos.filter((p) => p.estado !== 'cancelada');
    const nTerm = todos.filter(terminado).length, nCurso = todos.filter(enCurso).length;

    if (!datos.proyectos.length) {
      v.innerHTML = `<div class="tarjeta vacio"><h2>Aún no hay proyectos</h2><p>Empieza creando tu primer proyecto y agrega a tu equipo.</p><button class="primario" id="crearP">Crear proyecto</button></div>`;
      $('#crearP').onclick = () => editarProyecto(); return;
    }
    const f = panelVista.avance || '';
    const visibles = todos.filter((p) => !f || (f === 'terminados' ? terminado(p) : enCurso(p)))
      .sort((a, b) => (terminado(a) - terminado(b)) || (TIPOS_PROYECTO.findIndex((x) => x[0] === a.tipo) - TIPOS_PROYECTO.findIndex((x) => x[0] === b.tipo)));

    v.innerHTML = `
      <section class="hero">
        <div class="hero-texto">
          <p class="hero-kicker">Agencia Atenea · Equipo de investigación</p>
          <h2 class="hero-titulo">Avance de <span>nuestros proyectos</span></h2>
          <p class="hero-sub">Notas de política, evaluaciones, documentos técnicos de soporte y diagnósticos que el equipo lidera para la Agencia.</p>
        </div>
        <div class="hero-accion">
          <button class="btn-magenta" id="btnSolicitar">Solicitar acompañamiento del equipo</button>
          <p>¿Tu área necesita apoyo de investigación en un proyecto? Cuéntanos.</p>
        </div>
      </section>
      <div class="kpis">
        <div class="tarjeta kpi"><div class="valor">${todos.length}</div><div class="etiqueta">Proyectos</div></div>
        <div class="tarjeta kpi"><div class="valor">${nCurso}</div><div class="etiqueta">En curso</div></div>
        <div class="tarjeta kpi"><div class="valor">${nTerm}</div><div class="etiqueta">Terminados</div></div>
        <button class="tarjeta kpi kpi-boton ${panelVista.semana ? 'kpi-activo' : ''}" id="kSemana" title="Ver las tareas completadas en los últimos 7 días"><div class="valor">${completadasSemana}</div><div class="etiqueta">Tareas completadas últimos 7 días ${panelVista.semana ? '▲' : '▼'}</div></button>
      </div>
      ${panelVista.semana ? `<div class="tarjeta" style="margin-bottom:14px"><h3>Completadas en los últimos 7 días</h3><ul class="lista-simple">${datos.tareas.filter((t) => t.completadaEl && t.completadaEl >= hace7).sort((a, b) => b.completadaEl.localeCompare(a.completadaEl))
        .map((t) => { const p = proyecto(t.proyectoId) || {}; return `<li data-proy="${p.id}"><span style="color:var(--ok)">✓</span><span style="flex:1">${esc(t.titulo)} <span class="muted">· ${esc(p.nombre || '')}</span></span><span class="muted" style="min-width:70px;text-align:right">${fmtCorto(t.completadaEl)}</span></li>`; }).join('') || '<p class="muted">No se completaron tareas en los últimos 7 días.</p>'}</ul></div>` : ''}
      <div class="barra panel-barra">
        <div class="filtro-tipo filtro-avance">${[['', 'Todos', todos.length], ['curso', 'En curso', nCurso], ['terminados', 'Terminados', nTerm]]
          .map(([k, n, c]) => `<button data-avance="${k}" class="${f === k ? 'activa' : ''}">${n} <span class="n">${c}</span></button>`).join('')}</div>
        <span class="espacio"></span>
        <div class="campo"><select id="panelProy">${opcionesProyectos('', 'Abrir un proyecto…')}</select></div>
      </div>
      <div class="grid panel-grid">${visibles.map((p) => { const av = avanceProyecto(p.id); const fin = terminado(p); return `
        <div class="tarjeta proy-pub" style="--c:${p.color}">
          <div class="fila-meta" style="margin-top:0">${chipTipo(p)}<span class="estado-pub ${fin ? 'fin' : ''}">${fin ? '✓ Terminado' : 'En curso'}</span></div>
          <h3 class="enlace-p" data-proy="${p.id}">${esc(p.nombre)}</h3>
          ${p.descripcion ? `<p class="muted desc-pub">${esc(p.descripcion)}</p>` : ''}
          <div class="fila-meta"><span>Avance</span><strong>${av}%</strong></div>${barra(av, p.color)}
          ${p.documento ? `<div style="margin-top:10px">${botonDocumento(p, 'chico ancho')}</div>` : ''}
        </div>`; }).join('') || '<p class="muted">No hay proyectos en este grupo.</p>'}</div>`;
    enlazarComunes(v);
    $('#panelProy').onchange = (e) => { if (e.target.value) abrirProyecto(e.target.value); };
    $('#kSemana').onclick = () => { panelVista.semana = !panelVista.semana; render(); };
    $$('[data-avance]', v).forEach((b) => { b.onclick = () => { panelVista.avance = b.dataset.avance; render(); }; });
    $('#btnSolicitar').onclick = solicitarAcompanamiento;
  }

  // Solicitud de acompañamiento: no requiere token. Se envía por correo (si está configurado) o como "issue" del repositorio.
  const TIPOS_APOYO = ['Diseño de evaluación', 'Análisis de datos', 'Nota de política o documento técnico', 'Revisión de un documento', 'Diagnóstico', 'Otro'];
  function solicitarAcompanamiento() {
    const destino = config.correoSolicitudes;
    abrirModal({
      titulo: 'Solicitar acompañamiento del equipo de investigación',
      textoAceptar: destino ? 'Enviar por correo' : 'Enviar solicitud',
      cuerpo: [
        `<p class="ayuda completo" style="margin:0">Completa los datos y el equipo de investigación revisará tu solicitud. ${destino ? 'Se abrirá tu correo con el mensaje listo para enviar.' : 'Se abrirá GitHub con la solicitud lista para enviar (necesitas una cuenta de GitHub).'}</p>`,
        campo('Tu nombre', '<input name="s_nombre" required>'),
        campo('Correo institucional', '<input type="email" name="s_correo" required>'),
        campo('Área o dependencia', '<input name="s_area" required>'),
        campo('Tipo de apoyo', `<select name="s_tipo">${TIPOS_APOYO.map((x) => `<option>${x}</option>`).join('')}</select>`),
        campo('Nombre del proyecto o iniciativa', '<input name="s_proy" required>', true),
        campo('¿Qué necesitas del equipo?', '<textarea name="s_desc" required placeholder="Pregunta o necesidad, productos esperados, datos disponibles…"></textarea>', true),
        campo('Fecha en que lo necesitas', '<input type="date" name="s_fecha">'),
        campo('Prioridad', '<select name="s_prio"><option>Normal</option><option>Alta</option><option>Urgente</option></select>'),
      ].join(''),
      alGuardar: (c) => {
        const g = (n) => val(c, n);
        const titulo = `Solicitud de acompañamiento: ${g('s_proy')} (${g('s_area')})`;
        const cuerpo = [`Nombre: ${g('s_nombre')}`, `Correo: ${g('s_correo')}`, `Área o dependencia: ${g('s_area')}`, `Proyecto o iniciativa: ${g('s_proy')}`, `Tipo de apoyo: ${g('s_tipo')}`, `Fecha requerida: ${g('s_fecha') || 'Sin definir'}`, `Prioridad: ${g('s_prio')}`, '', 'Necesidad:', g('s_desc')].join('\n');
        const url = destino
          ? `mailto:${encodeURIComponent(destino)}?subject=${encodeURIComponent(titulo)}&body=${encodeURIComponent(cuerpo)}`
          : `https://github.com/${encodeURIComponent(config.owner || 'jsrodriguez95')}/${encodeURIComponent(config.repo || 'seguimiento-investigaciones')}/issues/new?title=${encodeURIComponent(titulo)}&body=${encodeURIComponent(cuerpo)}`;
        window.open(url, destino ? '_self' : '_blank', 'noopener');
        toast('Solicitud lista para enviar. ¡Gracias!');
      },
    });
  }

  function enlazarComunes(v) {
    $$('[data-tarea]', v).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
    $$('[data-proy]', v).forEach((e) => { e.onclick = () => abrirProyecto(e.dataset.proy); });
    $$('[data-asis]', v).forEach((e) => { e.onclick = () => irA('equipo'); });
  }

  function tareasFiltradas() {
    const q = filtros.texto.toLowerCase();
    return datos.tareas.filter((t) =>
      (!filtros.proyecto || t.proyectoId === filtros.proyecto) &&
      (!filtros.asistente || (filtros.asistente === '_ninguno' ? !t.asignados.length : t.asignados.includes(filtros.asistente))) &&
      (!filtros.estado || (filtros.estado === '_vencidas' ? estaVencida(t) : t.estado === filtros.estado)) &&
      (filtros.semana ? (t.estado === 'completada' && t.completadaEl && t.completadaEl >= sumar(hoyISO(), -7)) : (!filtros.ocultarCompletadas || t.estado !== 'completada')) &&
      (!filtros.proyecto || !filtros.hito || (filtros.hito === '_ninguna' ? !t.hitoId : t.hitoId === filtros.hito)) &&
      (!filtros.proyecto || !filtros.categoria || t.categoriaId === filtros.categoria) &&
      (!q || (t.titulo + ' ' + t.descripcion + ' ' + Object.values(t.valores).join(' ')).toLowerCase().includes(q))
    ).sort(porFin);
  }

  function barraFiltros(extra = '') {
    return `
      <div class="campo"><label>Asignada a</label><select id="fAsis">${opciones([...datos.asistentes.map((a) => [a.id, a.nombre]), ['_ninguno', 'Sin asignar']], filtros.asistente, 'Todos')}</select></div>
      ${extra}`;
  }

  function vistaTareas(v) {
    const ts = tareasFiltradas();
    const pSel = proyecto(filtros.proyecto);
    const filtrosP = pSel ? (pSel.hitos.length ? `<div class="campo"><label>Hito</label><select id="fFase">${opciones([...hitosOrdenados(pSel).map((h) => [h.id, h.nombre]), ['_ninguna', 'Sin hito']], filtros.hito, 'Todos')}</select></div>` : '') +
      (pSel.categorias.length ? `<div class="campo"><label>Categoría</label><select id="fCat">${opciones(pSel.categorias.map((c) => [c.id, c.nombre]), filtros.categoria, 'Todas')}</select></div>` : '') : '';
    const colsExtra = pSel ? pSel.campos.filter((cf) => cf.enTabla) : [];
    v.innerHTML = `
      <div class="barra">
        ${barraFiltros(`${filtrosP}<div class="campo"><label>Estado</label><select id="fEst">${opciones([...ESTADOS, ['_vencidas', 'Vencidas']], filtros.estado, 'Todos')}</select></div>
        <div class="campo"><label>Buscar</label><input id="fTxt" value="${esc(filtros.texto)}" placeholder="Título o descripción"></div>
        <div class="casillas"><label><input type="checkbox" id="fOcultar" ${filtros.ocultarCompletadas ? 'checked' : ''} ${filtros.semana ? 'disabled' : ''}>Ocultar completadas</label></div>
        <button id="fSemana" class="${filtros.semana ? 'primario' : ''}" title="Muestra solo las tareas completadas en los últimos 7 días">✓ Completadas últimos 7 días</button>`)}
        <span class="espacio"></span>
        <div class="casillas"><button id="mTabla" class="${filtros.modo === 'tabla' ? 'primario' : ''}">Lista</button><button id="mTablero" class="${filtros.modo === 'tablero' ? 'primario' : ''}">Tablero</button></div>
        <button class="primario" id="nuevaT">+ Nueva tarea</button>
      </div>
      <div id="contTareas"></div>`;
    const cont = $('#contTareas');
    if (filtros.modo === 'tabla') {
      cont.innerHTML = ts.length ? `<div class="tabla-envoltorio"><table><thead><tr><th>Tarea</th>${pSel ? '' : '<th>Proyecto</th>'}<th>Hito / categoría</th>${colsExtra.map((cf) => `<th>${esc(cf.nombre)}</th>`).join('')}<th>Asignada a</th><th>Inicio</th><th>Fin</th><th style="width:140px">Avance</th><th>Estado</th><th>Comentarios</th></tr></thead><tbody>
        ${ts.map((t) => { const p = proyecto(t.proyectoId) || {}; return `<tr class="clic" data-tarea="${t.id}">
          <td>${esc(t.titulo)}${t.prioridad === 'alta' ? ' <span class="vencida" title="Prioridad alta">!</span>' : ''}</td>
          ${pSel ? '' : `<td><span class="punto" style="background:${p.color || '#999'}"></span>${esc(p.nombre || '—')}</td>`}
          <td>${chipsTarea(t) || '<span class="muted">—</span>'}</td>
          ${colsExtra.map((cf) => `<td>${valorCampoHtml(cf, t.valores[cf.id])}</td>`).join('')}
          <td>${avatares(t.asignados)}</td><td>${fmtCorto(t.inicio)}</td>
          <td class="${estaVencida(t) ? 'vencida' : ''}">${fmtCorto(t.fin)}</td>
          <td><div class="fila-meta" style="margin:0 0 3px"><span></span><span>${t.avance}%</span></div>${barra(t.avance, p.color)}</td>
          <td>${etiquetaEstado(t.estado)}</td><td>${botonComentarios(t)}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<div class="tarjeta vacio">No hay tareas con estos filtros.</div>';
    } else {
      cont.innerHTML = `<div class="kanban">${ESTADOS.map(([e, n]) => { const col = ts.filter((t) => t.estado === e); return `
        <div class="columna" data-estado="${e}"><h3><span>${n}</span><span class="muted">${col.length}</span></h3>
        ${col.map((t) => { const p = proyecto(t.proyectoId) || {}; return `<div class="ficha" draggable="true" data-tarea="${t.id}" style="border-left-color:${p.color || '#999'}">
          <div class="titulo">${esc(t.titulo)}</div><div class="muted" style="margin-bottom:6px">${esc(p.nombre || '')}</div>
          ${chipsTarea(t) ? `<div style="margin-bottom:6px">${chipsTarea(t)}</div>` : ''}${barra(t.avance, p.color)}<div class="fila-meta"><span>${avatares(t.asignados)}</span><span class="${estaVencida(t) ? 'vencida' : ''}">${fmtCorto(t.fin)}</span></div><div style="margin-top:6px">${botonComentarios(t)}</div></div>`; }).join('')}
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
    $('#fAsis').onchange = (e) => { filtros.asistente = e.target.value; render(); };
    if ($('#fFase')) $('#fFase').onchange = (e) => { filtros.hito = e.target.value; render(); };
    if ($('#fCat')) $('#fCat').onchange = (e) => { filtros.categoria = e.target.value; render(); };
    $('#fEst').onchange = (e) => { filtros.estado = e.target.value; render(); };
    $('#fOcultar').onchange = (e) => { filtros.ocultarCompletadas = e.target.checked; render(); };
    $('#fSemana').onclick = () => { filtros.semana = !filtros.semana; render(); };
    $('#fTxt').oninput = (e) => { filtros.texto = e.target.value; clearTimeout(vistaTareas._t); vistaTareas._t = setTimeout(() => { render(); const i = $('#fTxt'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $('#mTabla').onclick = () => { filtros.modo = 'tabla'; render(); };
    $('#mTablero').onclick = () => { filtros.modo = 'tablero'; render(); };
    $('#nuevaT').onclick = () => editarTarea();
    $$('[data-tarea]', cont).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
    enlazarComentarios(cont);
  }

  function vistaGantt(v) {
    const escalas = { dia: 34, semana: 16, mes: 5 };
    const dw = escalas[gantt.escala];
    // Solo se muestra el Gantt de un proyecto a la vez
    if (!proyecto(gantt.proyecto)) gantt.proyecto = (proyecto(actual.proyecto) || datos.proyectos[0] || {}).id || '';
    const proys = datos.proyectos.filter((p) => p.id === gantt.proyecto);
    const filtraT = (t) => !gantt.asistente || t.asignados.includes(gantt.asistente);

    v.innerHTML = `
      <div class="barra">
        <div class="campo"><label>Asignada a</label><select id="gAsis">${opciones(datos.asistentes.map((a) => [a.id, a.nombre]), gantt.asistente, 'Todos')}</select></div>
        <div class="campo"><label>Escala</label><select id="gEsc">${opciones([['dia', 'Días'], ['semana', 'Semanas'], ['mes', 'Meses']], gantt.escala)}</select></div>
        <div class="campo"><label>Color de barras</label><select id="gColor">${opciones([['hito', 'Por hito'], ['categoria', 'Por categoría'], ['asistente', 'Por asistente'], ['estado', 'Por estado']], gantt.colorPor)}</select></div>
        <span class="espacio"></span>
        <button id="gHoy">Ir a hoy</button>
        <button class="primario" id="gNueva">+ Nueva tarea</button>
      </div>
      <div class="gantt" id="ganttCont"></div>
      <p class="muted" style="margin-top:8px">Clic en una barra o nombre para editar. ◆ = hito (verde si se cumplió, borde rojo si venció). Borde rojo en una barra = tarea vencida; naranja = termina después de su hito. La línea roja vertical es hoy.</p>`;

    $('#gAsis').onchange = (e) => { gantt.asistente = e.target.value; render(); };
    $('#gEsc').onchange = (e) => { gantt.escala = e.target.value; render(); };
    $('#gColor').onchange = (e) => { gantt.colorPor = e.target.value; render(); };
    $('#gNueva').onclick = () => editarTarea(null, gantt.proyecto ? { proyectoId: gantt.proyecto } : {});

    const todas = proys.flatMap((p) => tareasDe(p.id).filter(filtraT));
    const fechas = [...todas.flatMap((t) => [t.inicio, t.fin]), ...proys.flatMap((p) => [p.inicio, p.fin, ...p.hitos.map((h) => h.fecha)]), hoyISO()].filter(Boolean).sort();
    const cont = $('#ganttCont');
    if (!proys.length) { cont.innerHTML = '<div class="vacio">No hay proyectos.</div>'; return; }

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
      if (gantt.colorPor === 'categoria') { const c = categoria(p, t.categoriaId); return c ? c.color : p.color; }
      if (gantt.colorPor === 'hito') { const f = hitoDe(p, t.hitoId); return f ? f.color : p.color; }
      if (gantt.colorPor === 'estado') return { pendiente: '#9aa1ab', en_progreso: '#2457d6', en_revision: '#7e22ce', bloqueada: '#d1343a', completada: '#2f9e44' }[t.estado];
      return p.color;
    };

    let filas = `<div class="g-fila g-cabecera"><div class="g-etiqueta">Proyecto / tarea</div>
      <div class="g-linea" style="width:${ancho}px"><div class="g-escala superior">${sup}</div><div class="g-escala">${inf}</div></div></div>`;

    proys.forEach((p) => {
      const ts = tareasDe(p.id).filter(filtraT).sort((a, b) => (a.inicio || '9999').localeCompare(b.inicio || '9999') || porFin(a, b));
      const r = rangoProyecto(p.id); const av = avanceProyecto(p.id);
      const barraP = r.ini && r.fin ? `<div class="g-barra resumen" style="left:${x(r.ini)}px;width:${(dias(r.ini, r.fin) + 1) * dw}px;background:${p.color}" title="${esc(p.nombre)}: ${fmt(r.ini)} → ${fmt(r.fin)} · ${av}%"><div class="relleno" style="width:${av}%"></div></div>` : '';
      filas += `<div class="g-fila grupo"><div class="g-etiqueta" data-editp="${p.id}"><span class="punto" style="background:${p.color}"></span><span class="nombre">${esc(p.nombre)}</span><span class="muted">${av}%</span></div>
        <div class="g-linea" style="width:${ancho}px">${capaFondo}${barraP}</div></div>`;
      const filaTarea = (t, sangria) => {
        const c = colorDe(t, p);
        const nombres = t.asignados.map((id) => (asistente(id) || {}).nombre).filter(Boolean).join(', ');
        const deps = t.dependencias.map((id) => (tarea(id) || {}).titulo).filter(Boolean).join(', ');
        const cat = categoria(p, t.categoriaId);
        const h = hitoDe(p, t.hitoId); const tarde = h && h.fecha && t.fin > h.fecha && t.estado !== 'completada';
        const tip = `${t.titulo}\n${fmt(t.inicio)} → ${fmt(t.fin)} · ${t.avance}% · ${NOMBRE_ESTADO[t.estado]}${cat ? '\nCategoría: ' + cat.nombre : ''}${nombres ? '\nAsignada a: ' + nombres : ''}${deps ? '\nDepende de: ' + deps : ''}${tarde ? '\n⚠ Termina después de su hito' : ''}`;
        const elemento = !(t.inicio && t.fin) ? `<span class="g-sinfecha" data-tarea="${t.id}" style="left:${hoyX + dw + 6}px">Sin fechas · clic para asignarlas</span>` : `<div class="g-barra ${estaVencida(t) ? 'vencida-g' : tarde ? 'tarde-g' : ''}" data-tarea="${t.id}" style="left:${x(t.inicio)}px;width:${Math.max(dw, (dias(t.inicio, t.fin) + 1) * dw)}px;background:${c}" title="${esc(tip)}"><div class="relleno" style="width:${t.avance}%"></div><span class="texto">${t.avance}%${nombres && dw * (dias(t.inicio, t.fin) + 1) > 90 ? ' · ' + esc(nombres) : ''}</span></div>`;
        filas += `<div class="g-fila"><div class="g-etiqueta" data-tarea="${t.id}" title="${esc(tip)}"><span class="nombre" style="padding-left:${sangria}px">${esc(t.titulo)}</span>${avatares(t.asignados).includes('avatar') ? avatares(t.asignados) : ''}</div>
          <div class="g-linea" style="width:${ancho}px">${capaFondo}${elemento}</div></div>`;
      };
      if (p.hitos.length) {
        const grupos = [...hitosOrdenados(p).map((h) => ({ h, ts: ts.filter((t) => t.hitoId === h.id) })), { h: null, ts: ts.filter((t) => !hitoDe(p, t.hitoId)) }];
        grupos.forEach(({ h, ts: tf }) => {
          if (!h && !tf.length) return;
          if (gantt.asistente && !tf.length) return;
          const e = h ? estadoHito(p, h) : null;
          const ini = tf.map((t) => t.inicio).filter(Boolean).sort()[0] || (h && h.fecha);
          const fin = [h && h.fecha, ...tf.map((t) => t.fin)].filter(Boolean).sort().pop();
          const col = (h && h.color) || '#9aa1ab';
          const avH = e ? e.avance : 0;
          const bH = ini && fin && tf.length ? `<div class="g-barra fase" style="left:${x(ini)}px;width:${(dias(ini, fin) + 1) * dw}px;border-color:${col}" title="${esc(h ? h.nombre : 'Sin hito')} · ${avH}%"><div class="relleno" style="width:${avH}%;background:${col}"></div></div>` : '';
          const rombo = h && h.fecha ? `<div class="g-hito ${e.vencido ? 'g-hito-vencido' : ''}" data-ghito="${h.id}" style="left:${x(h.fecha) + dw / 2 - 8}px;background:${e.cumplido ? '#2f9e44' : col}" title="◆ ${esc(h.nombre)} · ${fmt(h.fecha)} · ${e.texto}"></div>` : '';
          filas += `<div class="g-fila subgrupo"><div class="g-etiqueta" data-editp="${p.id}"><span class="nombre" style="padding-left:10px"><span style="color:${col}">◆</span> ${esc(h ? h.nombre : 'Sin hito')}</span><span class="muted">${h && h.fecha ? fmtCorto(h.fecha) : ''}</span></div>
            <div class="g-linea" style="width:${ancho}px">${capaFondo}${bH}${rombo}</div></div>`;
          tf.forEach((t) => filaTarea(t, 30));
        });
      } else ts.forEach((t) => filaTarea(t, 16));
      if (!ts.length) filas += `<div class="g-fila"><div class="g-etiqueta muted" data-nuevap="${p.id}"><span class="nombre" style="padding-left:16px">+ Agregar tarea</span></div><div class="g-linea" style="width:${ancho}px">${capaFondo}</div></div>`;
    });
    cont.innerHTML = filas;
    $$('[data-tarea]', cont).forEach((e) => { e.onclick = () => editarTarea(e.dataset.tarea); });
    $$('[data-editp]', cont).forEach((e) => { e.onclick = () => editarProyecto(e.dataset.editp); });
    $$('[data-ghito]', cont).forEach((e) => { e.onclick = () => editarProyecto(gantt.proyecto); });
    $$('[data-nuevap]', cont).forEach((e) => { e.onclick = () => editarTarea(null, { proyectoId: e.dataset.nuevap }); });
    const irHoy = () => { cont.scrollLeft = Math.max(0, hoyX - cont.clientWidth / 3); };
    $('#gHoy').onclick = irHoy; irHoy();
  }

  function nombreDescarga(p) {
    return (p.nombre || 'documento').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) + '.pdf';
  }
  function botonDocumento(p, clase) {
    if (!p.documento) return '';
    const ext = /^https?:\/\//i.test(p.documento);
    return `<a class="btn-doc ${clase || ''}" href="${esc(p.documento)}" ${ext ? 'target="_blank" rel="noopener"' : `download="${esc(nombreDescarga(p))}"`} title="Descargar la última versión del documento">⬇ Documento PDF</a>`;
  }

  function vistaProyectos(v) {
    const cuenta = (k) => datos.proyectos.filter((p) => (p.tipo || '') === k).length;
    const visibles = datos.proyectos.filter((p) => !filtroTipo || (filtroTipo === '_sin' ? !p.tipo : p.tipo === filtroTipo));
    v.innerHTML = `<div class="barra"><h2 style="margin:0">Proyectos</h2><span class="espacio"></span><button class="primario" id="nuevoP">+ Nuevo proyecto</button></div>
      <div class="filtro-tipo">${[['', 'Todos', datos.proyectos.length], ...TIPOS_PROYECTO.map(([k, n]) => [k, n, cuenta(k)]), ...(cuenta('') ? [['_sin', 'Sin tipo', cuenta('')]] : [])]
        .map(([k, n, c]) => `<button data-tipo="${k}" class="${filtroTipo === k ? 'activa' : ''}">${esc(n)} <span class="n">${c}</span></button>`).join('')}</div>
      <div class="grid">${visibles.map((p) => {
        const ts = tareasDe(p.id); const av = avanceProyecto(p.id); const r = rangoProyecto(p.id);
        const equipo = [...new Set(ts.flatMap((t) => t.asignados))];
        const ven = ts.filter(estaVencida).length;
        return `<div class="tarjeta" style="border-top:4px solid ${p.color}">
          <div class="fila-meta" style="margin-top:0"><span class="etiqueta-estado e-${p.estado === 'activa' ? 'en_progreso' : p.estado === 'finalizada' ? 'completada' : p.estado === 'pausada' ? 'bloqueada' : 'pendiente'}">${esc(NOMBRE_ESTADO_P[p.estado] || p.estado)}</span><span>${plural(p.hitos.length, 'hito')} · ${plural(p.categorias.length, 'categoría')} · ${plural(p.campos.length, 'campo')}</span></div>
          <div style="margin-bottom:4px">${chipTipo(p)}</div>
          <h3 class="enlace-p" data-abrir="${p.id}">${esc(p.nombre)}</h3>
          <p class="muted" style="margin-bottom:10px">${esc(p.descripcion || '')}</p>
          <div class="fila-meta"><span>Avance</span><span>${av}%</span></div>${barra(av, p.color)}
          <div class="fila-meta"><span>${fmt(r.ini)} → ${fmt(r.fin)}</span><span>${ts.filter((t) => t.estado === 'completada').length}/${ts.length} tareas${ven ? ` · <span class="vencida">${plural(ven, 'vencida')}</span>` : ''}</span></div>
          <div class="fila-meta"><span>${p.lider ? 'IP: ' + esc(p.lider) : ''}</span><span>${avatares(equipo)}</span></div>
          ${p.ficha.length ? `<dl class="ficha-p">${p.ficha.map((f) => `<dt>${esc(f.etiqueta)}</dt><dd>${/^https?:\/\//i.test(f.valor) ? `<a href="${esc(f.valor)}" target="_blank" rel="noopener">${esc(f.valor)}</a>` : esc(f.valor) || '—'}</dd>`).join('')}</dl>` : ''}
          ${p.hitos.length ? `<div class="fases-p">${hitosOrdenados(p).map((h) => { const e = estadoHito(p, h); return `<div><div class="fila-meta"><span><span style="color:${e.cumplido ? 'var(--ok)' : h.color}">◆</span> ${esc(h.nombre)} <span class="muted">· ${h.fecha ? fmtCorto(h.fecha) : 'sin fecha'}</span></span>${e.etiqueta}</div>${barra(e.avance, h.color)}</div>`; }).join('')}</div>` : ''}
          ${p.documento ? `<div style="margin-top:10px">${botonDocumento(p, 'chico ancho')}</div>` : ''}
          <div style="display:flex;gap:6px;margin-top:10px">
            <button class="chico primario" data-abrir="${p.id}">Abrir</button>
            <button class="chico" data-gantt="${p.id}">Gantt</button>
            <button class="chico" data-vertareas="${p.id}">Tareas</button>
            <button class="chico" data-nuevat="${p.id}">+ Tarea</button>
            <span class="espacio"></span>
            <button class="chico" data-editp="${p.id}">Editar</button>
          </div></div>`;
      }).join('')}<button class="tarjeta nuevo-p" id="nuevoP2">+ Agregar un proyecto</button></div>`;
    $$('[data-tipo]', v).forEach((b) => { b.onclick = () => { filtroTipo = b.dataset.tipo; render(); }; });
    $('#nuevoP2').onclick = () => editarProyecto();
    $('#nuevoP').onclick = () => editarProyecto();
    $$('[data-gantt]', v).forEach((e) => { e.onclick = () => abrirProyecto(e.dataset.gantt, 'gantt'); });
    $$('[data-abrir]', v).forEach((e) => { e.onclick = () => abrirProyecto(e.dataset.abrir); });
    $$('[data-vertareas]', v).forEach((e) => { e.onclick = () => abrirProyecto(e.dataset.vertareas, 'tareas'); });
    $$('[data-nuevat]', v).forEach((e) => { e.onclick = () => editarTarea(null, { proyectoId: e.dataset.nuevat }); });
    $$('[data-editp]', v).forEach((e) => { e.onclick = () => editarProyecto(e.dataset.editp); });
  }

  function vistaEquipo(v) {
    v.innerHTML = `<div class="barra"><h2 style="margin:0">Equipo</h2><span class="espacio"></span><button class="primario" id="nuevoA">+ Agregar integrante</button></div>
      <div class="grid">${datos.asistentes.map((a) => {
        const ts = datos.tareas.filter((t) => t.asignados.includes(a.id));
        const abiertas = ts.filter((t) => t.estado !== 'completada').sort(porFin);
        const ven = abiertas.filter(estaVencida).length;
        const proys = [...new Set(ts.map((t) => t.proyectoId))].map(proyecto).filter(Boolean);
        return `<div class="tarjeta">
          <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
            <span class="avatar" style="background:${a.color};width:38px;height:38px;font-size:14px;margin:0">${esc(iniciales(a.nombre))}</span>
            <div style="flex:1"><h3 style="margin:0">${esc(a.nombre)}</h3><p class="muted">${esc(a.rol || '')}${a.correo ? ' · ' + esc(a.correo) : ''}</p></div>
            <button class="chico" data-edita="${a.id}">Editar</button>
          </div>
          <div class="fila-meta"><span>${abiertas.length} abiertas · ${ts.length - abiertas.length} completadas</span>${ven ? `<span class="vencida">${plural(ven, 'vencida')}</span>` : ''}</div>
          <div class="fila-meta"><span>${proys.map((p) => `<span class="punto" style="background:${p.color}" title="${esc(p.nombre)}"></span>`).join('')}${proys.map((p) => esc(p.nombre)).join(', ')}</span></div>
          <ul class="lista-simple">${abiertas.map(filaTareaLista).join('') || '<p class="muted">Sin tareas abiertas.</p>'}</ul>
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
  $('#btnNuevoProyecto').onclick = () => editarProyecto();
  window.addEventListener('beforeunload', (e) => { if (sucio) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (sucio) guardar(); } });
  cargar();
})();
