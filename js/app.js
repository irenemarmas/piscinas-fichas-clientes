// ==================== Utilidades ====================
const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
}

function formatDateDMY(iso) {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = d.getFullYear();
  return `${dd}/${mm}/${yy}`;
}

function cleanPhoneForWa(raw) {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length <= 9) digits = '34' + digits; // asume España
  return digits;
}

let toastTimer = null;
function toast(msg) {
  const el = qs('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 1600);
}

// ==================== Tema ====================
function initTheme() {
  const saved = localStorage.getItem('theme');
  const theme = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(theme);
}
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('theme', theme);
  qs('#btnTheme').textContent = theme === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

// ==================== Router ====================
window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', () => {
  initTheme();
  qs('#btnTheme').addEventListener('click', toggleTheme);
  qs('#btnBack').addEventListener('click', () => { location.hash = '#/'; });
  qs('#fabAdd').addEventListener('click', onAddPiscina);
  qs('#lightboxClose').addEventListener('click', closeLightbox);
  qs('#lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLightbox(); });
  qs('#btnExport').addEventListener('click', onExport);
  qs('#btnImport').addEventListener('click', () => qs('#importFile').click());
  qs('#importFile').addEventListener('change', onImportFileSelected);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  route();
});

function route() {
  const hash = location.hash;
  const m = hash.match(/^#\/piscina\/(.+)$/);
  if (m) {
    renderFichaView(decodeURIComponent(m[1]));
  } else {
    renderListView();
  }
}

// ==================== Lista principal ====================
const listState = { search: '', filter: 'todos', sort: 'nombre' };

async function onAddPiscina() {
  const p = await DB.createPiscina({ nombre: '' });
  location.hash = '#/piscina/' + encodeURIComponent(p.id);
}

async function renderListView() {
  qs('#btnBack').hidden = true;
  qs('#topTitle').textContent = 'Mis Piscinas';
  qs('#fabAdd').hidden = false;
  qs('#btnExport').hidden = false;
  qs('#btnImport').hidden = false;

  const app = qs('#app');
  app.innerHTML = `
    <div class="search-row">
      <input type="text" class="search-input" id="searchInput" placeholder="Buscar por nombre o dirección..." value="${escapeHtml(listState.search)}">
    </div>
    <div class="filter-row">
      <button class="chip" data-filter="todos">Todos</button>
      <button class="chip" data-filter="comunidad">Comunidades</button>
      <button class="chip" data-filter="particular">Particulares</button>
    </div>
    <div class="sort-row">
      <button class="sort-btn" id="sortBtn"></button>
    </div>
    <div class="pool-list" id="poolList"></div>
  `;

  qsa('.chip', app).forEach(chip => {
    chip.classList.toggle('active', chip.dataset.filter === listState.filter);
    chip.addEventListener('click', () => {
      listState.filter = chip.dataset.filter;
      renderListView();
    });
  });

  const sortBtn = qs('#sortBtn');
  const setSortLabel = () => { sortBtn.textContent = 'Ordenar: ' + (listState.sort === 'nombre' ? 'Nombre ⌄' : 'Ruta ⌄'); };
  setSortLabel();
  sortBtn.addEventListener('click', () => {
    listState.sort = listState.sort === 'nombre' ? 'orden' : 'nombre';
    setSortLabel();
    drawPoolList();
  });

  qs('#searchInput').addEventListener('input', (e) => {
    listState.search = e.target.value;
    drawPoolList();
  });

  await drawPoolList();
}

async function onExport() {
  toast('Preparando copia de seguridad...');
  const data = await DB.exportAll();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `piscinas-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Copia de seguridad descargada');
}

function onImportFileSelected(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(reader.result);
      const n = (data.piscinas || []).length;
      if (!confirm(`Se importarán ${n} piscinas desde la copia de seguridad. Las que ya existan (mismo id) se sobrescribirán. ¿Continuar?`)) return;
      const count = await DB.importAll(data);
      toast(`✓ Importadas ${count} piscinas`);
      route();
    } catch (err) {
      alert('No se pudo leer el archivo de copia de seguridad: ' + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

const ESTADO_META = {
  facil: { emoji: '🟢', label: 'Fácil', color: 'var(--facil)' },
  normal: { emoji: '🟡', label: 'Normal', color: 'var(--normal)' },
  guerra: { emoji: '🟠', label: 'Da guerra', color: 'var(--guerra)' },
  problematica: { emoji: '🔴', label: 'Problemática', color: 'var(--problematica)' }
};

async function drawPoolList() {
  const listEl = qs('#poolList');
  if (!listEl) return;
  let piscinas = await DB.getAllPiscinas();

  if (listState.filter !== 'todos') {
    piscinas = piscinas.filter(p => p.tipoCliente === listState.filter);
  }
  if (listState.search.trim()) {
    const q = listState.search.trim().toLowerCase();
    piscinas = piscinas.filter(p =>
      (p.nombre || '').toLowerCase().includes(q) ||
      (p.direccion || '').toLowerCase().includes(q)
    );
  }
  piscinas.sort((a, b) => {
    if (listState.sort === 'nombre') return (a.nombre || '').localeCompare(b.nombre || '', 'es');
    return (a.orden || 0) - (b.orden || 0);
  });

  if (!piscinas.length) {
    listEl.innerHTML = `<div class="empty-state">No hay piscinas todavía.<br>Toca "+" para añadir la primera.</div>`;
    return;
  }

  listEl.innerHTML = piscinas.map(p => {
    const meta = ESTADO_META[p.estado] || ESTADO_META.normal;
    const dias = (p.organizacion?.diasMantenimiento || []).join(' ');
    return `
      <div class="pool-card" style="border-left-color:${meta.color}" data-id="${escapeHtml(p.id)}">
        <div class="estado-dot">${meta.emoji}</div>
        <div class="pool-info">
          <div class="pool-name">${escapeHtml(p.nombre || 'Sin nombre')}</div>
          <div class="pool-sub">${escapeHtml(p.direccion || '')}</div>
          <div class="pool-tags">
            <span class="tag ${p.tipoCliente === 'comunidad' ? 'comunidad' : ''}">${p.tipoCliente === 'comunidad' ? 'Comunidad' : 'Particular'}</span>
            ${dias ? `<span class="tag">${escapeHtml(dias)}</span>` : ''}
          </div>
        </div>
        <div class="chev">›</div>
      </div>
    `;
  }).join('');

  qsa('.pool-card', listEl).forEach(card => {
    card.addEventListener('click', () => {
      location.hash = '#/piscina/' + encodeURIComponent(card.dataset.id);
    });
  });
}

// ==================== Ficha de piscina ====================
let currentPiscina = null;
const saveDebounced = debounce(async () => {
  if (currentPiscina) await DB.savePiscina(currentPiscina);
}, 400);

function scheduleSave() { saveDebounced(); }

async function renderFichaView(id) {
  qs('#btnBack').hidden = false;
  qs('#fabAdd').hidden = true;
  qs('#btnExport').hidden = true;
  qs('#btnImport').hidden = true;

  let p = await DB.getPiscina(id);
  if (!p) { location.hash = '#/'; return; }
  currentPiscina = p;
  qs('#topTitle').textContent = p.nombre || 'Nueva piscina';

  const app = qs('#app');
  app.innerHTML = `
    <div class="ficha-header">
      <input type="text" class="ficha-name-input" id="nombreInput" placeholder="Nombre de la piscina" value="${escapeHtml(p.nombre)}">
      <div class="estado-row" id="estadoRow"></div>
      <div class="quick-actions" id="quickActions"></div>
    </div>
    <div id="resumenWrap"></div>
    <div class="accordion" id="accordion"></div>
    <button class="btn-save" id="btnGuardar">💾 Guardar ficha</button>
    <button class="btn-danger" id="btnDelete">Eliminar esta piscina</button>
  `;

  qs('#btnGuardar').addEventListener('click', async () => {
    await DB.savePiscina(p);
    toast('✓ Ficha guardada');
    location.hash = '#/';
  });

  qs('#nombreInput').addEventListener('input', (e) => {
    p.nombre = e.target.value;
    qs('#topTitle').textContent = p.nombre || 'Nueva piscina';
    scheduleSave();
    drawPoolList(); // si vuelve atrás, ya está actualizado
  });

  drawEstadoRow(p);
  drawQuickActions(p);
  drawResumen(p);
  drawAccordion(p);

  qs('#btnDelete').addEventListener('click', async () => {
    if (confirm(`¿Eliminar "${p.nombre || 'esta piscina'}"? Esta acción no se puede deshacer.`)) {
      await DB.deletePiscina(p.id);
      toast('Piscina eliminada');
      location.hash = '#/';
    }
  });
}

function drawEstadoRow(p) {
  const row = qs('#estadoRow');
  row.innerHTML = Object.entries(ESTADO_META).map(([key, meta]) => `
    <button class="estado-btn ${key} ${p.estado === key ? 'selected' : ''}" data-estado="${key}">
      <span>${meta.emoji}</span>
      <span class="label">${meta.label}</span>
    </button>
  `).join('');
  qsa('.estado-btn', row).forEach(btn => {
    btn.addEventListener('click', () => {
      p.estado = btn.dataset.estado;
      qsa('.estado-btn', row).forEach(b => b.classList.toggle('selected', b === btn));
      scheduleSave();
    });
  });
}

function drawQuickActions(p) {
  const wrap = qs('#quickActions');
  const tel = p.organizacion.telefono;
  const dir = p.direccion;
  wrap.innerHTML = `
    <a class="qa-btn ${tel ? '' : 'secondary'}" href="${tel ? 'tel:' + escapeHtml(tel) : '#'}" ${tel ? '' : 'aria-disabled="true" style="pointer-events:none;opacity:.4"'}>
      <span class="ico">📞</span>Llamar
    </a>
    <a class="qa-btn ${tel ? '' : 'secondary'}" href="${tel ? 'https://wa.me/' + cleanPhoneForWa(tel) : '#'}" target="_blank" rel="noopener" ${tel ? '' : 'aria-disabled="true" style="pointer-events:none;opacity:.4"'}>
      <span class="ico">💬</span>WhatsApp
    </a>
    <a class="qa-btn ${dir ? '' : 'secondary'}" href="${dir ? 'https://maps.google.com/?q=' + encodeURIComponent(dir) : '#'}" target="_blank" rel="noopener" ${dir ? '' : 'aria-disabled="true" style="pointer-events:none;opacity:.4"'}>
      <span class="ico">🗺️</span>Cómo llegar
    </a>
  `;
}

// ---- Resumen rápido ----
function metodoAccesoLabel(m) {
  return { llamar: 'llamar', whatsapp: 'WhatsApp', directo: 'entrar directamente' }[m] || '';
}
function cloroPhLabel(v) {
  return { baja: 'suele bajar', sube: 'suele subir', estable: 'estable' }[v] || v;
}
const ENTORNO_LABELS = {
  muchosArboles: 'Muchos árboles', muchoSol: 'Mucho sol', muchaSombra: 'Mucha sombra',
  vientoConTierra: 'Viento con tierra', muchosInsectos: 'Muchos insectos',
  muchoUso: 'Mucho uso', pocoUso: 'Poco uso'
};

function buildResumenSections(p) {
  const secs = [];
  const o = p.organizacion;

  // Acceso
  const accesoLines = [];
  if (o.diasMantenimiento.length) accesoLines.push(`Días: ${o.diasMantenimiento.join(', ')}`);
  if (o.horarioRecomendado) accesoLines.push(`Horario: ${o.horarioRecomendado}`);
  if (o.horaLimite) accesoLines.push(`Hora límite: ${o.horaLimite}`);
  if (o.avisarAntes) accesoLines.push(`⚠️ Avisar antes de entrar${o.metodoAcceso ? ' (' + metodoAccesoLabel(o.metodoAcceso) + ')' : ''}`);
  else if (o.metodoAcceso) accesoLines.push(`Acceso: ${metodoAccesoLabel(o.metodoAcceso)}`);
  if (o.tenemosLlaves) accesoLines.push('Tenemos llaves');
  if (o.tenemosMando) accesoLines.push('Tenemos mando');
  if (o.hayAlarma) accesoLines.push(`Hay alarma${o.codigoAlarma ? ' · código ' + o.codigoAlarma : ''}`);
  if (o.codigoPortal) accesoLines.push(`Código portal: ${o.codigoPortal}`);
  if (o.dondeAparcar) accesoLines.push(`Dónde aparcar: ${o.dondeAparcar}`);
  if (o.otrasNotasAcceso) accesoLines.push(o.otrasNotasAcceso);
  if (accesoLines.length) secs.push({ icon: '🔑', title: 'Acceso', lines: accesoLines });

  // Trucos personales (apartado destacado)
  if (p.trucos && p.trucos.trim()) {
    secs.push({ icon: '💡', title: 'Trucos personales', lines: [p.trucos], highlight: true });
  }

  // Mantenimiento
  const m = p.mantenimiento;
  const mantLines = [];
  const tareas = [];
  if (m.aspirarSkimmer) tareas.push('Aspirar por skimmer');
  if (m.aspirarLimpiafondos) tareas.push('Aspirar por limpiafondos');
  if (m.necesitaRosca) tareas.push('Necesita rosca');
  if (m.robot) tareas.push('Robot');
  if (m.cepillarParedes) tareas.push('Cepillar paredes');
  if (m.cepillarLineaAgua) tareas.push('Cepillar línea de agua');
  if (tareas.length) mantLines.push(tareas.join(' · '));
  if (m.cloro !== 'estable') mantLines.push(`Cloro: ${cloroPhLabel(m.cloro)}`);
  if (m.ph !== 'estable') mantLines.push(`pH: ${cloroPhLabel(m.ph)}`);
  if (m.observaciones) mantLines.push(m.observaciones);
  if (mantLines.length) secs.push({ icon: '🧹', title: 'Cómo se limpia', lines: mantLines });

  // Averías activas
  const activas = p.averias.filter(a => !a.solucionado);
  if (activas.length) secs.push({ icon: '🛠️', title: `Averías activas (${activas.length})`, lines: activas.map(a => a.texto), warning: true });

  // Última intervención
  if (p.historial.length) {
    const last = [...p.historial].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))[0];
    secs.push({ icon: '📅', title: 'Última intervención', lines: [`${formatDateDMY(last.fecha)} — ${last.texto}`] });
  }

  // Cliente
  if (p.cliente.notas && p.cliente.notas.trim()) secs.push({ icon: '🗒️', title: 'Cliente', lines: [p.cliente.notas] });

  // Entorno
  const entornoChips = Object.entries(ENTORNO_LABELS).filter(([k]) => p.entorno[k]).map(([, label]) => label);
  if (entornoChips.length) secs.push({ icon: '🌳', title: 'Entorno', lines: [entornoChips.join(' · ')] });

  // General
  const genLines = [];
  if (p.volumen) genLines.push(`Volumen: ${p.volumen} m³`);
  if (p.medidas) genLines.push(`Medidas: ${p.medidas}`);
  if (p.profundidad) genLines.push(`Profundidad: ${p.profundidad}`);
  if (p.tipoPiscina) genLines.push(`Tipo: ${p.tipoPiscina === 'skimmer' ? 'Skimmer' : 'Desbordante'}`);
  if (p.tipoFiltro) genLines.push(`Filtro: ${p.tipoFiltro}`);
  if (p.observacionesGenerales) genLines.push(p.observacionesGenerales);
  if (genLines.length) secs.push({ icon: '🏊', title: 'General', lines: genLines });

  // Instalación
  const i = p.instalacion;
  const instLines = [];
  if (i.tipoBomba) instLines.push(`Bomba: ${i.tipoBomba}`);
  if (i.tipoFiltro) instLines.push(`Filtro: ${i.tipoFiltro}`);
  if (i.prefiltro) instLines.push(`Prefiltro: ${i.prefiltro}`);
  if (i.dosificador) instLines.push(`Dosificador: ${i.dosificador}`);
  const extras = [];
  if (i.electrolisis) extras.push('Electrólisis');
  if (i.reguladorPh) extras.push('Regulador de pH');
  if (i.reguladorCloro) extras.push('Regulador de cloro');
  if (extras.length) instLines.push(extras.join(' · '));
  if (i.notas) instLines.push(i.notas);
  if (instLines.length) secs.push({ icon: '⚙️', title: 'Instalación', lines: instLines });

  // Valoración
  const v = p.valoracion;
  const valLines = [];
  if (v.dificultad) valLines.push(`Dificultad: ${'★'.repeat(v.dificultad)}`);
  if (v.suciedad) valLines.push(`Suciedad: ${'★'.repeat(v.suciedad)}`);
  if (v.consumoCloro) valLines.push(`Consumo de cloro: ${'★'.repeat(v.consumoCloro)}`);
  if (v.consumoPh) valLines.push(`Consumo de pH: ${'★'.repeat(v.consumoPh)}`);
  if (v.tiempoHabitual) valLines.push(`Tiempo habitual: ${v.tiempoHabitual === '40+' ? '+40' : v.tiempoHabitual} min`);
  if (valLines.length) secs.push({ icon: '⭐', title: 'Valoración', lines: valLines });

  // Fotos
  if (p.fotos.length) secs.push({ icon: '📷', title: 'Fotos', lines: [`${p.fotos.length} foto${p.fotos.length > 1 ? 's' : ''} guardadas`] });

  return secs;
}

function drawResumen(p) {
  const wrap = qs('#resumenWrap');
  const secs = buildResumenSections(p);
  if (!secs.length) { wrap.innerHTML = ''; return; }

  wrap.innerHTML = `
    <div class="resumen-card" id="resumenCard">
      <button class="resumen-head" id="resumenToggle">
        <span class="ico">📋</span>
        <span class="title">Resumen rápido</span>
        <span class="arrow">›</span>
      </button>
      <div class="resumen-body">
        ${secs.map(s => `
          <div class="resumen-block ${s.highlight ? 'highlight' : ''} ${s.warning ? 'warning' : ''}">
            <div class="resumen-block-title">${s.icon} ${escapeHtml(s.title)}</div>
            ${s.lines.map(l => `<div class="resumen-line">${escapeHtml(l)}</div>`).join('')}
          </div>
        `).join('')}
      </div>
    </div>
  `;

  qs('#resumenToggle').addEventListener('click', () => {
    qs('#resumenCard').classList.toggle('collapsed');
  });
}

// ---- Constructores de controles reutilizables ----
function switchHtml(path, checked, label) {
  return `
    <div class="toggle-row">
      <div class="toggle-label">${escapeHtml(label)}</div>
      <label class="switch">
        <input type="checkbox" data-path="${path}" ${checked ? 'checked' : ''}>
        <span class="track"></span>
        <span class="knob"></span>
      </label>
    </div>
  `;
}

function bindSwitches(container, p) {
  qsa('input[type=checkbox][data-path]', container).forEach(input => {
    input.addEventListener('change', () => {
      setPath(p, input.dataset.path, input.checked);
      scheduleSave();
    });
  });
}

function bindTextInputs(container, p) {
  qsa('[data-path]', container).forEach(input => {
    if (input.type === 'checkbox') return;
    const evt = (input.tagName === 'SELECT') ? 'change' : 'input';
    input.addEventListener(evt, () => {
      setPath(p, input.dataset.path, input.value);
      scheduleSave();
      if (input.dataset.path === 'direccion' || input.dataset.path === 'organizacion.telefono') {
        drawQuickActions(p);
      }
    });
  });
}

function sectionWrap(id, icon, title, subtitle, bodyHtml, openByDefault) {
  return `
    <div class="section ${openByDefault ? 'open' : ''}" data-section="${id}">
      <button class="section-head">
        <span class="ico">${icon}</span>
        <span class="title">${title}${subtitle ? ` <span style="color:var(--text-2);font-weight:600;font-size:14px;">· ${subtitle}</span>` : ''}</span>
        <span class="arrow">›</span>
      </button>
      <div class="section-body">${bodyHtml}</div>
    </div>
  `;
}

function bindAccordionToggles(container) {
  qsa('.section-head', container).forEach(head => {
    head.addEventListener('click', () => {
      head.closest('.section').classList.toggle('open');
    });
  });
}

const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function drawAccordion(p) {
  const acc = qs('#accordion');

  const averiasActivas = p.averias.filter(a => !a.solucionado).length;
  const ultimaHist = p.historial[0];

  acc.innerHTML = [
    sectionWrap('general', '🏊', 'General', p.tipoCliente === 'comunidad' ? 'Comunidad' : 'Particular', htmlGeneral(p), false),
    sectionWrap('acceso', '🔑', 'Organización y acceso', null, htmlAcceso(p), true),
    sectionWrap('cliente', '🗒️', 'Notas de cliente', null, htmlCliente(p), false),
    sectionWrap('mantenimiento', '🧹', 'Mantenimiento habitual', null, htmlMantenimiento(p), false),
    sectionWrap('entorno', '🌳', 'Entorno', null, htmlEntorno(p), false),
    sectionWrap('instalacion', '⚙️', 'Instalación', null, htmlInstalacion(p), false),
    sectionWrap('averias', '🛠️', 'Averías y puntos débiles', averiasActivas ? `${averiasActivas} activa${averiasActivas > 1 ? 's' : ''}` : 'sin pendientes', htmlAverias(p), averiasActivas > 0),
    sectionWrap('historial', '📅', 'Historial', ultimaHist ? formatDateDMY(ultimaHist.fecha) : null, htmlHistorial(p), false),
    sectionWrap('fotos', '📷', 'Fotos', p.fotos.length ? `${p.fotos.length}` : null, htmlFotos(p), false),
    sectionWrap('valoracion', '⭐', 'Valoración rápida', null, htmlValoracion(p), false),
    sectionWrap('trucos', '💡', 'Trucos personales', null, htmlTrucos(p), true),
  ].join('');

  bindAccordionToggles(acc);
  bindTextInputs(acc, p);
  bindSwitches(acc, p);

  wireGeneral(acc, p);
  wireAcceso(acc, p);
  wireMantenimiento(acc, p);
  wireAverias(acc, p);
  wireHistorial(acc, p);
  wireFotos(acc, p);
  wireValoracion(acc, p);
}

// ---- General ----
function htmlGeneral(p) {
  return `
    <div class="field">
      <label>Dirección</label>
      <input type="text" data-path="direccion" value="${escapeHtml(p.direccion)}" placeholder="Calle, número, población">
    </div>
    <div class="field">
      <label>Tipo de cliente</label>
      <div class="segmented" id="tipoClienteSeg">
        <button data-val="particular" class="${p.tipoCliente === 'particular' ? 'active' : ''}">Particular</button>
        <button data-val="comunidad" class="${p.tipoCliente === 'comunidad' ? 'active' : ''}">Comunidad</button>
      </div>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Volumen (m³)</label>
        <input type="text" inputmode="decimal" data-path="volumen" value="${escapeHtml(p.volumen)}">
      </div>
      <div class="field">
        <label>Profundidad</label>
        <input type="text" data-path="profundidad" value="${escapeHtml(p.profundidad)}" placeholder="ej. 1,20 - 2,00 m">
      </div>
    </div>
    <div class="field">
      <label>Medidas</label>
      <input type="text" data-path="medidas" value="${escapeHtml(p.medidas)}" placeholder="ej. 8 x 4 m">
    </div>
    <div class="field">
      <label>Tipo de piscina</label>
      <div class="segmented" id="tipoPiscinaSeg">
        <button data-val="skimmer" class="${p.tipoPiscina === 'skimmer' ? 'active' : ''}">Skimmer</button>
        <button data-val="desbordante" class="${p.tipoPiscina === 'desbordante' ? 'active' : ''}">Desbordante</button>
      </div>
    </div>
    <div class="field">
      <label>Tipo de filtro</label>
      <input type="text" data-path="tipoFiltro" value="${escapeHtml(p.tipoFiltro)}">
    </div>
    <div class="field">
      <label>Observaciones generales</label>
      <textarea data-path="observacionesGenerales">${escapeHtml(p.observacionesGenerales)}</textarea>
    </div>
  `;
}
function wireGeneral(acc, p) {
  const seg1 = qs('#tipoClienteSeg', acc);
  qsa('button', seg1).forEach(b => b.addEventListener('click', () => {
    p.tipoCliente = b.dataset.val;
    qsa('button', seg1).forEach(x => x.classList.toggle('active', x === b));
    scheduleSave();
  }));
  const seg2 = qs('#tipoPiscinaSeg', acc);
  qsa('button', seg2).forEach(b => b.addEventListener('click', () => {
    p.tipoPiscina = b.dataset.val;
    qsa('button', seg2).forEach(x => x.classList.toggle('active', x === b));
    scheduleSave();
  }));
}

// ---- Acceso / organización ----
function htmlAcceso(p) {
  const o = p.organizacion;
  return `
    <div class="field">
      <label>Días de mantenimiento</label>
      <div class="daychip-row" id="diasRow">
        ${DIAS.map(d => `<button class="daychip ${o.diasMantenimiento.includes(d) ? 'active' : ''}" data-dia="${d}">${d}</button>`).join('')}
      </div>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Horario recomendado</label>
        <input type="text" data-path="organizacion.horarioRecomendado" value="${escapeHtml(o.horarioRecomendado)}" placeholder="ej. mañanas">
      </div>
      <div class="field">
        <label>Hora límite</label>
        <input type="time" data-path="organizacion.horaLimite" value="${escapeHtml(o.horaLimite)}">
      </div>
    </div>
    <div class="field">
      <label>Teléfono de contacto</label>
      <input type="text" inputmode="tel" data-path="organizacion.telefono" value="${escapeHtml(o.telefono)}" placeholder="para llamar / WhatsApp">
    </div>
    ${switchHtml('organizacion.avisarAntes', o.avisarAntes, 'Avisar antes de entrar')}
    <div class="field" style="margin-top:10px">
      <label>Cómo avisar / acceder</label>
      <div class="segmented" id="metodoSeg">
        <button data-val="llamar" class="${o.metodoAcceso === 'llamar' ? 'active' : ''}">Llamar</button>
        <button data-val="whatsapp" class="${o.metodoAcceso === 'whatsapp' ? 'active' : ''}">WhatsApp</button>
        <button data-val="directo" class="${o.metodoAcceso === 'directo' ? 'active' : ''}">Directo</button>
      </div>
    </div>
    ${switchHtml('organizacion.tenemosLlaves', o.tenemosLlaves, 'Tenemos llaves')}
    ${switchHtml('organizacion.tenemosMando', o.tenemosMando, 'Tenemos mando')}
    ${switchHtml('organizacion.hayAlarma', o.hayAlarma, 'Hay alarma')}
    <div class="field" style="margin-top:10px">
      <label>Código de alarma</label>
      <input type="text" data-path="organizacion.codigoAlarma" value="${escapeHtml(o.codigoAlarma)}">
    </div>
    <div class="field">
      <label>Código portal</label>
      <input type="text" data-path="organizacion.codigoPortal" value="${escapeHtml(o.codigoPortal)}">
    </div>
    <div class="field">
      <label>Dónde aparcar</label>
      <input type="text" data-path="organizacion.dondeAparcar" value="${escapeHtml(o.dondeAparcar)}">
    </div>
    <div class="field">
      <label>Otras notas de acceso</label>
      <textarea data-path="organizacion.otrasNotasAcceso">${escapeHtml(o.otrasNotasAcceso)}</textarea>
    </div>
  `;
}
function wireAcceso(acc, p) {
  const diasRow = qs('#diasRow', acc);
  qsa('.daychip', diasRow).forEach(chip => {
    chip.addEventListener('click', () => {
      const d = chip.dataset.dia;
      const arr = p.organizacion.diasMantenimiento;
      const idx = arr.indexOf(d);
      if (idx >= 0) arr.splice(idx, 1); else arr.push(d);
      chip.classList.toggle('active');
      scheduleSave();
    });
  });
  const seg = qs('#metodoSeg', acc);
  qsa('button', seg).forEach(b => b.addEventListener('click', () => {
    p.organizacion.metodoAcceso = p.organizacion.metodoAcceso === b.dataset.val ? '' : b.dataset.val;
    qsa('button', seg).forEach(x => x.classList.toggle('active', x.dataset.val === p.organizacion.metodoAcceso));
    scheduleSave();
  }));
}

// ---- Cliente ----
function htmlCliente(p) {
  return `
    <div class="field">
      <label>Notas profesionales</label>
      <textarea data-path="cliente.notas" placeholder="Prefiere aviso previo, le gusta revisar el trabajo, suele estar ausente, no mover tumbonas, cerrar siempre la llave del agua...">${escapeHtml(p.cliente.notas)}</textarea>
    </div>
  `;
}

// ---- Mantenimiento ----
function htmlMantenimiento(p) {
  const m = p.mantenimiento;
  return `
    ${switchHtml('mantenimiento.aspirarSkimmer', m.aspirarSkimmer, 'Aspirar por skimmer')}
    ${switchHtml('mantenimiento.aspirarLimpiafondos', m.aspirarLimpiafondos, 'Aspirar por toma limpiafondos')}
    ${switchHtml('mantenimiento.necesitaRosca', m.necesitaRosca, 'Necesita rosca')}
    ${switchHtml('mantenimiento.robot', m.robot, 'Robot')}
    ${switchHtml('mantenimiento.cepillarParedes', m.cepillarParedes, 'Cepillar paredes')}
    ${switchHtml('mantenimiento.cepillarLineaAgua', m.cepillarLineaAgua, 'Cepillar línea de agua')}
    <div class="field" style="margin-top:14px">
      <label>Cloro — comportamiento habitual</label>
      <div class="segmented" id="cloroSeg">
        <button data-val="baja" class="${m.cloro === 'baja' ? 'active' : ''}">Baja</button>
        <button data-val="estable" class="${m.cloro === 'estable' ? 'active' : ''}">Estable</button>
        <button data-val="sube" class="${m.cloro === 'sube' ? 'active' : ''}">Sube</button>
      </div>
    </div>
    <div class="field">
      <label>pH — comportamiento habitual</label>
      <div class="segmented" id="phSeg">
        <button data-val="baja" class="${m.ph === 'baja' ? 'active' : ''}">Baja</button>
        <button data-val="estable" class="${m.ph === 'estable' ? 'active' : ''}">Estable</button>
        <button data-val="sube" class="${m.ph === 'sube' ? 'active' : ''}">Sube</button>
      </div>
    </div>
    <div class="field">
      <label>Observaciones</label>
      <textarea data-path="mantenimiento.observaciones">${escapeHtml(m.observaciones)}</textarea>
    </div>
  `;
}
function wireMantenimiento(acc, p) {
  const cloroSeg = qs('#cloroSeg', acc);
  qsa('button', cloroSeg).forEach(b => b.addEventListener('click', () => {
    p.mantenimiento.cloro = b.dataset.val;
    qsa('button', cloroSeg).forEach(x => x.classList.toggle('active', x === b));
    scheduleSave();
  }));
  const phSeg = qs('#phSeg', acc);
  qsa('button', phSeg).forEach(b => b.addEventListener('click', () => {
    p.mantenimiento.ph = b.dataset.val;
    qsa('button', phSeg).forEach(x => x.classList.toggle('active', x === b));
    scheduleSave();
  }));
}

// ---- Entorno ----
function htmlEntorno(p) {
  const e = p.entorno;
  const items = [
    ['muchosArboles', 'Muchos árboles'], ['muchoSol', 'Mucho sol'], ['muchaSombra', 'Mucha sombra'],
    ['vientoConTierra', 'Viento con tierra'], ['muchosInsectos', 'Muchos insectos'],
    ['muchoUso', 'Mucho uso'], ['pocoUso', 'Poco uso']
  ];
  return items.map(([k, label]) => switchHtml('entorno.' + k, e[k], label)).join('');
}

// ---- Instalación ----
function htmlInstalacion(p) {
  const i = p.instalacion;
  return `
    <div class="field">
      <label>Tipo de bomba</label>
      <input type="text" data-path="instalacion.tipoBomba" value="${escapeHtml(i.tipoBomba)}">
    </div>
    <div class="field">
      <label>Tipo de filtro</label>
      <input type="text" data-path="instalacion.tipoFiltro" value="${escapeHtml(i.tipoFiltro)}">
    </div>
    <div class="field">
      <label>Prefiltro</label>
      <input type="text" data-path="instalacion.prefiltro" value="${escapeHtml(i.prefiltro)}">
    </div>
    <div class="field">
      <label>Dosificador</label>
      <input type="text" data-path="instalacion.dosificador" value="${escapeHtml(i.dosificador)}">
    </div>
    ${switchHtml('instalacion.electrolisis', i.electrolisis, 'Electrólisis')}
    ${switchHtml('instalacion.reguladorPh', i.reguladorPh, 'Regulador automático de pH')}
    ${switchHtml('instalacion.reguladorCloro', i.reguladorCloro, 'Regulador de cloro')}
    <div class="field" style="margin-top:10px">
      <label>Notas</label>
      <textarea data-path="instalacion.notas">${escapeHtml(i.notas)}</textarea>
    </div>
  `;
}

// ---- Averías ----
function htmlAverias(p) {
  return `
    <div id="averiasList">${renderAveriasList(p)}</div>
    <div class="add-row">
      <input type="text" id="nuevaAveria" placeholder="Ej. la bomba pierde agua...">
      <button class="btn-add" id="btnAddAveria">+</button>
    </div>
  `;
}
function renderAveriasList(p) {
  if (!p.averias.length) return `<div class="hint">Sin averías registradas.</div>`;
  const ordenadas = [...p.averias].sort((a, b) => (a.solucionado - b.solucionado) || (b.fecha || '').localeCompare(a.fecha || ''));
  return ordenadas.map(a => `
    <div class="averia-item ${a.solucionado ? 'done' : ''}" data-id="${a.id}">
      <button class="averia-check ${a.solucionado ? 'done' : ''}" data-id="${a.id}">${a.solucionado ? '✓' : ''}</button>
      <div style="flex:1">
        <div class="averia-text">${escapeHtml(a.texto)}</div>
        <div class="averia-date">${a.solucionado ? 'Solucionado' : 'Desde'} ${formatDateDMY(a.solucionado ? (a.fechaSolucionado || a.fecha) : a.fecha)}</div>
      </div>
    </div>
  `).join('');
}
function wireAverias(acc, p) {
  const listWrap = qs('#averiasList', acc);
  const rebind = () => {
    listWrap.innerHTML = renderAveriasList(p);
    qsa('.averia-check', listWrap).forEach(btn => {
      btn.addEventListener('click', () => {
        const a = p.averias.find(x => x.id === btn.dataset.id);
        a.solucionado = !a.solucionado;
        a.fechaSolucionado = a.solucionado ? DB.todayISO() : null;
        scheduleSave();
        rebind();
        updateSectionSubtitle('averias', p);
      });
    });
  };
  rebind();
  qs('#btnAddAveria', acc).addEventListener('click', () => {
    const input = qs('#nuevaAveria', acc);
    const texto = input.value.trim();
    if (!texto) return;
    p.averias.push({ id: DB.uid(), texto, fecha: DB.todayISO(), solucionado: false, fechaSolucionado: null });
    input.value = '';
    scheduleSave();
    rebind();
    updateSectionSubtitle('averias', p);
  });
}

// ---- Historial ----
function htmlHistorial(p) {
  return `
    <div class="add-row">
      <textarea id="nuevoHistorial" placeholder="Qué se ha hecho hoy... (la fecha se guarda sola)" style="min-height:44px"></textarea>
      <button class="btn-add" id="btnAddHistorial">+</button>
    </div>
    <div id="historialList" style="margin-top:8px">${renderHistorialList(p)}</div>
  `;
}
function renderHistorialList(p) {
  if (!p.historial.length) return `<div class="hint">Todavía no hay intervenciones registradas.</div>`;
  const ordenados = [...p.historial].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  return ordenados.map(h => `
    <div class="historial-item">
      <div class="historial-fecha">${formatDateDMY(h.fecha)}</div>
      <div class="historial-texto">${escapeHtml(h.texto)}</div>
    </div>
  `).join('');
}
function wireHistorial(acc, p) {
  qs('#btnAddHistorial', acc).addEventListener('click', () => {
    const input = qs('#nuevoHistorial', acc);
    const texto = input.value.trim();
    if (!texto) return;
    p.historial.push({ id: DB.uid(), fecha: DB.todayISO(), texto });
    input.value = '';
    scheduleSave();
    qs('#historialList', acc).innerHTML = renderHistorialList(p);
    updateSectionSubtitle('historial', p);
  });
}

// ---- Fotos ----
const FOTO_CATEGORIAS = [
  ['general', 'Vista general'], ['sala', 'Sala de máquinas'], ['averia', 'Averías'], ['instalacion', 'Instalación'], ['otras', 'Otras']
];
function htmlFotos(p) {
  return `
    <div id="fotosWrap">${renderFotosWrap(p)}</div>
  `;
}
function renderFotosWrap(p) {
  return FOTO_CATEGORIAS.map(([key, label]) => {
    const fotos = p.fotos.filter(f => f.categoria === key);
    return `
      <div class="foto-cat">
        <div class="foto-cat-title">${label}</div>
        <div class="foto-grid">
          ${fotos.map(f => `
            <div class="foto-thumb" data-id="${f.id}">
              <img data-id="${f.id}" alt="${label}">
              <button class="foto-del" data-id="${f.id}">✕</button>
            </div>
          `).join('')}
          <label class="foto-add">
            +
            <input type="file" accept="image/*" capture="environment" data-cat="${key}" style="display:none">
          </label>
        </div>
      </div>
    `;
  }).join('');
}
function wireFotos(acc, p) {
  const wrap = qs('#fotosWrap', acc);

  function paintThumbs() {
    qsa('img[data-id]', wrap).forEach(img => {
      const foto = p.fotos.find(f => f.id === img.dataset.id);
      if (foto && foto.blob) img.src = URL.createObjectURL(foto.blob);
    });
  }
  function rebind() {
    wrap.innerHTML = renderFotosWrap(p);
    paintThumbs();

    qsa('input[type=file][data-cat]', wrap).forEach(input => {
      input.addEventListener('change', async () => {
        const file = input.files[0];
        if (!file) return;
        p.fotos.push({ id: DB.uid(), categoria: input.dataset.cat, blob: file, fecha: DB.todayISO() });
        await DB.savePiscina(p);
        rebind();
        updateSectionSubtitle('fotos', p);
      });
    });
    qsa('.foto-del', wrap).forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        p.fotos = p.fotos.filter(f => f.id !== btn.dataset.id);
        scheduleSave();
        rebind();
        updateSectionSubtitle('fotos', p);
      });
    });
    qsa('.foto-thumb img', wrap).forEach(img => {
      img.addEventListener('click', () => openLightbox(img.src));
    });
  }
  rebind();
}

function openLightbox(src) {
  qs('#lightboxImg').src = src;
  qs('#lightbox').hidden = false;
}
function closeLightbox() {
  qs('#lightbox').hidden = true;
  qs('#lightboxImg').src = '';
}

// ---- Valoración ----
const TIEMPOS = ['15', '20', '30', '40', '40+'];
function htmlValoracion(p) {
  const v = p.valoracion;
  const starsRow = (key, label) => `
    <div class="valor-row">
      <div class="valor-label">${label}</div>
      <div class="stars" data-key="${key}">
        ${[1, 2, 3, 4, 5].map(n => `<button class="star ${v[key] >= n ? 'on' : ''}" data-n="${n}">★</button>`).join('')}
      </div>
    </div>
  `;
  return `
    ${starsRow('dificultad', 'Dificultad')}
    ${starsRow('suciedad', 'Suciedad')}
    ${starsRow('consumoCloro', 'Consumo de cloro')}
    ${starsRow('consumoPh', 'Consumo de pH')}
    <div class="field" style="margin-top:14px">
      <label>Tiempo habitual</label>
      <div class="segmented" id="tiempoSeg">
        ${TIEMPOS.map(t => `<button data-val="${t}" class="${v.tiempoHabitual === t ? 'active' : ''}">${t === '40+' ? '+40' : t} min</button>`).join('')}
      </div>
    </div>
  `;
}
function wireValoracion(acc, p) {
  qsa('.stars', acc).forEach(starsEl => {
    const key = starsEl.dataset.key;
    qsa('.star', starsEl).forEach(star => {
      star.addEventListener('click', () => {
        const n = Number(star.dataset.n);
        p.valoracion[key] = (p.valoracion[key] === n) ? 0 : n; // toggle a 0 si repites
        qsa('.star', starsEl).forEach(s => s.classList.toggle('on', Number(s.dataset.n) <= p.valoracion[key]));
        scheduleSave();
      });
    });
  });
  const seg = qs('#tiempoSeg', acc);
  qsa('button', seg).forEach(b => b.addEventListener('click', () => {
    p.valoracion.tiempoHabitual = b.dataset.val;
    qsa('button', seg).forEach(x => x.classList.toggle('active', x === b));
    scheduleSave();
  }));
}

// ---- Trucos ----
function htmlTrucos(p) {
  return `
    <div class="field">
      <textarea data-path="trucos" placeholder="El skimmer izquierdo aspira mejor, la rosca cuesta mucho, si llueve aparece arena, siempre necesita dos pastillas..." style="min-height:120px">${escapeHtml(p.trucos)}</textarea>
    </div>
  `;
}

function updateSectionSubtitle(sectionId, p) {
  const acc = qs('#accordion');
  const section = qs(`.section[data-section="${sectionId}"]`, acc);
  if (!section) return;
  const titleEl = qs('.title', section);
  if (sectionId === 'averias') {
    const n = p.averias.filter(a => !a.solucionado).length;
    titleEl.innerHTML = `Averías y puntos débiles ${n ? `<span style="color:var(--text-2);font-weight:600;font-size:14px;">· ${n} activa${n > 1 ? 's' : ''}</span>` : `<span style="color:var(--text-2);font-weight:600;font-size:14px;">· sin pendientes</span>`}`;
  } else if (sectionId === 'historial') {
    const last = [...p.historial].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))[0];
    titleEl.innerHTML = `Historial${last ? ` <span style="color:var(--text-2);font-weight:600;font-size:14px;">· ${formatDateDMY(last.fecha)}</span>` : ''}`;
  } else if (sectionId === 'fotos') {
    titleEl.innerHTML = `Fotos${p.fotos.length ? ` <span style="color:var(--text-2);font-weight:600;font-size:14px;">· ${p.fotos.length}</span>` : ''}`;
  }
}
