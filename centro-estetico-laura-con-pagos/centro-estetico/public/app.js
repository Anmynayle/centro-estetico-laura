const loginScreen = document.getElementById('login-screen');
const appDiv = document.getElementById('app');
const searchInput = document.getElementById('search');
const listSection = document.getElementById('list-section');
const detailSection = document.getElementById('detail-section');
const formSection = document.getElementById('form-section');
const patientsList = document.getElementById('patients-list');

let currentPatientId = null;
let currentPhotoBase64 = null;
let treatments = [];

async function checkAuth() {
  try {
    const res = await fetch('/api/me');
    const data = await res.json();
    if (data.loggedIn) showApp();
  } catch (e) {}
}

async function doLogin() {
  const password = document.getElementById('login-password').value;
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  if (res.ok) showApp();
  else document.getElementById('login-error').textContent = 'Contraseña incorrecta';
}

function showApp() {
  loginScreen.classList.add('hidden');
  appDiv.classList.remove('hidden');
  loadTreatments();
  loadPatients();
}

async function doLogout() {
  await fetch('/api/logout', { method: 'POST' });
  location.reload();
}

document.getElementById('login-password')?.addEventListener('keypress', e => {
  if (e.key === 'Enter') doLogin();
});

searchInput?.addEventListener('input', () => loadPatients(searchInput.value));

async function loadTreatments() {
  const res = await fetch('/api/treatments');
  treatments = await res.json();
}

async function loadPatients(q = '') {
  const res = await fetch(`/api/patients?q=${encodeURIComponent(q)}`);
  if (res.status === 401) { location.reload(); return; }
  const data = await res.json();
  patientsList.innerHTML = data.length === 0
    ? '<p style="color:#666;padding:1rem;">No se encontraron pacientes.</p>'
    : data.map(p => `
      <div class="card" onclick="showDetail(${p.id})">
        <div style="display:flex;align-items:center;gap:1rem;">
          ${p.foto ? `<img src="${p.foto}" class="patient-photo">` : '<div class="patient-photo" style="background:#eee;"></div>'}
          <div class="info">
            <strong>${p.nombre} ${p.apellido || ''}</strong>
            <div class="meta">
              ${p.tratamiento || 'Sin tratamiento'} · 
              Sesiones: ${p.sesiones_realizadas}/${p.paquete_sesiones} (quedan ${p.sesiones_restantes})<br>
              Pagado: $${p.pagado || 0} · Falta: $${p.falta_pagar || 0}
              ${p.proxima_cita ? ' · Cita: ' + p.proxima_cita : ''}
            </div>
          </div>
        </div>
        <div class="badge ${p.sesiones_restantes <= 2 ? 'warn' : ''}">
          ${p.sesiones_restantes} ses.
        </div>
      </div>
    `).join('');
}

async function showDetail(id) {
  currentPatientId = id;
  const res = await fetch(`/api/patients/${id}`);
  const p = await res.json();

  const clinicos = [
    ['Cardiacas', p.cardiacas], ['Hematológicas', p.hematologicas], ['Tabaco', p.tabaco],
    ['Renales', p.renales], ['Neurológicas', p.neurologicas], ['Alcohol', p.alcohol],
    ['Circulación', p.circulacion], ['Presión', p.presion], ['Drogas', p.drogas],
    ['Pulmonares', p.pulmonares], ['Piel', p.piel], ['Biopolímeros', p.biopolimeros],
    ['Digestivas', p.digestivas], ['Convulsiones', p.convulsiones], ['Hepatitis', p.hepatitis],
    ['Endocrinas', p.endocrinas], ['Marcapaso', p.marcapaso]
  ].filter(c => c[1]).map(c => c[0]).join(', ') || 'Ninguno';

  const zonas = ['Busto','Cadera','Cintura','Brazo D','Brazo I','Abdomen','Muslo De','Muslo Iz','Pantorrilla De','Pantorrilla Iz'];
  const medidasHtml = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g, '_');
    const m = p.medidas[key] || {};
    return `<tr><td>${z}</td><td>${m.inicio||'-'}</td><td>${m.medio||'-'}</td><td>${m.final||'-'}</td></tr>`;
  }).join('');

  detailSection.innerHTML = `
    <div class="detail-header">
      <div style="display:flex;gap:1rem;align-items:flex-start;">
        ${p.foto ? `<img src="${p.foto}" class="detail-photo">` : ''}
        <div>
          <button class="secondary" onclick="hideDetail()">← Volver</button>
          <h2 style="margin:0.5rem 0;">${p.nombre} ${p.apellido||''}</h2>
          <div class="remaining-big">Sesiones: <span>${p.sesiones_realizadas}</span> / ${p.paquete_sesiones} · Quedan <span>${p.sesiones_restantes}</span></div>
          <div style="font-size:1.2rem;margin-top:0.3rem;">
            Total: <strong>$${p.precio_total||0}</strong> · Abonado: <strong style="color:#2e7d32">$${p.pagado||0}</strong> · 
            Falta: <strong style="color:#c0392b">$${p.falta_pagar||0}</strong>
          </div>
          ${p.proxima_cita ? `<p>Próxima cita: <strong>${p.proxima_cita}</strong></p>` : ''}
        </div>
      </div>
      <div>
        <button onclick="downloadPDF(${p.id})">PDF</button>
        <button onclick="editPatient(${p.id})">Editar</button>
        <button class="danger" onclick="deletePatient(${p.id})">Eliminar</button>
      </div>
    </div>

    <div class="form-section">
      <h3>Tratamiento</h3>
      <p><strong>${p.tratamiento || '-'}</strong></p>
      <p>Diagnóstico: ${p.diagnostico || '-'}</p>
    </div>

    <div class="form-section">
      <h3>Pagos / Abonos</h3>
      ${p.payments.length === 0 ? '<p>Sin pagos registrados.</p>' : p.payments.map(pay => `
        <div class="session-row">
          <span>${pay.fecha} — $${pay.monto} ${pay.notas ? '('+pay.notas+')' : ''}</span>
          <button class="small danger" onclick="deletePayment(${pay.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addPayment(${p.id})">+ Registrar abono</button>
    </div>

    <div class="form-section">
      <h3>Sesiones</h3>
      ${p.sessions.length === 0 ? '<p>Sin sesiones.</p>' : p.sessions.map(s => `
        <div class="session-row">
          <span>Sesión ${s.numero} — ${s.fecha} ${s.notas ? '('+s.notas+')' : ''}</span>
          <button class="small danger" onclick="deleteSession(${s.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addSession(${p.id})">+ Marcar sesión</button>
    </div>

    <div class="form-section">
      <h3>Datos clínicos</h3>
      <p>${clinicos}</p>
    </div>

    <div class="form-section">
      <h3>Medidas</h3>
      <table class="medidas-table"><thead><tr><th>Zona</th><th>Inicio</th><th>Medio</th><th>Final</th></tr></thead><tbody>${medidasHtml}</tbody></table>
    </div>
  `;

  listSection.classList.add('hidden');
  formSection.classList.add('hidden');
  detailSection.classList.remove('hidden');
}

function hideDetail() {
  detailSection.classList.add('hidden');
  listSection.classList.remove('hidden');
  loadPatients(searchInput.value);
}

async function addSession(patientId) {
  const numero = prompt('Número de sesión:');
  if (!numero) return;
  const fecha = prompt('Fecha:', new Date().toISOString().slice(0,10));
  if (!fecha) return;
  await fetch(`/api/patients/${patientId}/sessions`, {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ numero: +numero, fecha, notas: prompt('Notas:') || '' })
  });
  showDetail(patientId);
}

async function deleteSession(id) {
  if (!confirm('¿Quitar sesión?')) return;
  await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
  if (currentPatientId) showDetail(currentPatientId);
}

async function addPayment(patientId) {
  const monto = prompt('Monto del abono:');
  if (!monto || isNaN(monto)) return;
  const fecha = prompt('Fecha:', new Date().toISOString().slice(0,10));
  if (!fecha) return;
  await fetch(`/api/patients/${patientId}/payments`, {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ monto: parseFloat(monto), fecha, notas: prompt('Notas:') || '' })
  });
  showDetail(patientId);
}

async function deletePayment(id) {
  if (!confirm('¿Eliminar este pago?')) return;
  await fetch(`/api/payments/${id}`, { method: 'DELETE' });
  if (currentPatientId) showDetail(currentPatientId);
}

async function deletePatient(id) {
  if (!confirm('¿Eliminar paciente y todo su historial?')) return;
  await fetch(`/api/patients/${id}`, { method: 'DELETE' });
  hideDetail();
}

function downloadPDF(id) { window.open(`/api/patients/${id}/pdf`, '_blank'); }

// ========== TRATAMIENTOS ==========
function showTreatments() {
  const html = `
    <div class="toolbar">
      <h2>Tratamientos</h2>
      <button onclick="hideTreatments()">← Volver</button>
    </div>
    <button onclick="showTreatmentForm()">+ Nuevo tratamiento</button>
    <div id="treatments-list" style="margin-top:1rem;"></div>
    <div id="treatment-form" class="hidden" style="margin-top:1rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.innerHTML = html;
  formSection.classList.remove('hidden');
  renderTreatmentsList();
}

function hideTreatments() {
  formSection.classList.add('hidden');
  listSection.classList.remove('hidden');
}

function renderTreatmentsList() {
  const div = document.getElementById('treatments-list');
  div.innerHTML = treatments.length === 0 ? '<p>No hay tratamientos.</p>' :
    treatments.map(t => `
      <div class="card" style="cursor:default;">
        <div>
          <strong>${t.nombre}</strong><br>
          <small>$${t.precio} · ${t.sesiones} sesiones</small>
          ${t.descripcion ? '<br><small>'+t.descripcion+'</small>' : ''}
        </div>
        <div>
          <button class="small" onclick="editTreatment(${t.id})">Editar</button>
          <button class="small danger" onclick="deleteTreatment(${t.id})">Eliminar</button>
        </div>
      </div>
    `).join('');
}

function showTreatmentForm(t = null) {
  const formDiv = document.getElementById('treatment-form');
  formDiv.classList.remove('hidden');
  formDiv.innerHTML = `
    <div class="form-section">
      <h3>${t ? 'Editar' : 'Nuevo'} tratamiento</h3>
      <form onsubmit="saveTreatment(event, ${t ? t.id : 'null'})">
        <label>Nombre <input name="nombre" required value="${t?.nombre||''}"></label>
        <label>Precio <input name="precio" type="number" step="0.01" required value="${t?.precio||''}"></label>
        <label>Número de sesiones <input name="sesiones" type="number" value="${t?.sesiones||10}"></label>
        <label>Descripción <textarea name="descripcion">${t?.descripcion||''}</textarea></label>
        <button type="submit">Guardar</button>
        <button type="button" class="secondary" onclick="document.getElementById('treatment-form').classList.add('hidden')">Cancelar</button>
      </form>
    </div>
  `;
}

async function saveTreatment(e, id) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/treatments/${id}` : '/api/treatments';
  await fetch(url, { method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) });
  await loadTreatments();
  renderTreatmentsList();
  document.getElementById('treatment-form').classList.add('hidden');
}

function editTreatment(id) {
  const t = treatments.find(x => x.id === id);
  if (t) showTreatmentForm(t);
}

async function deleteTreatment(id) {
  if (!confirm('¿Eliminar tratamiento?')) return;
  await fetch(`/api/treatments/${id}`, { method: 'DELETE' });
  await loadTreatments();
  renderTreatmentsList();
}

// ========== FORMULARIO PACIENTE ==========
function showNewForm() {
  currentPhotoBase64 = null;
  renderForm();
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

async function editPatient(id) {
  const res = await fetch(`/api/patients/${id}`);
  const p = await res.json();
  currentPhotoBase64 = p.foto || null;
  renderForm(p);
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

function renderForm(p = null) {
  const isEdit = !!p;
  const zonas = ['Busto','Cadera','Cintura','Brazo D','Brazo I','Abdomen','Muslo De','Muslo Iz','Pantorrilla De','Pantorrilla Iz'];
  const medidasRows = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g, '_');
    const m = (p?.medidas?.[key]) || {};
    return `<tr><td>${z}</td>
      <td><input name="med_${key}_inicio" value="${m.inicio||''}" placeholder="cm"></td>
      <td><input name="med_${key}_medio" value="${m.medio||''}"></td>
      <td><input name="med_${key}_final" value="${m.final||''}"></td></tr>`;
  }).join('');

  const clinicos = [
    ['cardiacas','E. Cardiacas'],['hematologicas','E. Hematológicas'],['tabaco','Tabaco'],
    ['renales','E. Renales'],['neurologicas','E. Neurológicas'],['alcohol','Alcohol'],
    ['circulacion','E. Circulación'],['presion','E. de Presión'],['drogas','Drogas'],
    ['pulmonares','E. Pulmonares'],['piel','Problemas de piel'],['biopolimeros','Biopolímeros'],
    ['digestivas','E. Digestivas'],['convulsiones','Convulsiones'],['hepatitis','Hepatitis'],
    ['endocrinas','E. Endocrinas'],['marcapaso','Marcapaso']
  ];

  const treatmentOptions = treatments.map(t => 
    `<option value="${t.id}" data-precio="${t.precio}" data-sesiones="${t.sesiones}" data-nombre="${t.nombre}" ${p?.treatment_id==t.id?'selected':''}>${t.nombre} ($${t.precio} - ${t.sesiones} ses.)</option>`
  ).join('');

  formSection.innerHTML = `
    <div class="toolbar">
      <h2>${isEdit ? 'Editar' : 'Nueva'} paciente</h2>
      <button class="secondary" onclick="cancelForm()">Cancelar</button>
    </div>
    <form id="patient-form" onsubmit="savePatient(event, ${isEdit?p.id:'null'})">
      <div class="form-section">
        <h3>Datos personales</h3>
        <div class="form-grid">
          <div><label>Nombre *</label><input name="nombre" required value="${p?.nombre||''}"></div>
          <div><label>Apellido</label><input name="apellido" value="${p?.apellido||''}"></div>
          <div><label>Teléfono</label><input name="telefono" value="${p?.telefono||''}"></div>
          <div><label>Cédula</label><input name="cedula" value="${p?.cedula||''}"></div>
          <div><label>Sexo</label><select name="sexo"><option value="">-</option><option value="F" ${p?.sexo==='F'?'selected':''}>F</option><option value="M" ${p?.sexo==='M'?'selected':''}>M</option></select></div>
          <div><label>Edad</label><input name="edad" type="number" value="${p?.edad||''}"></div>
          <div><label>Estatura</label><input name="estatura" value="${p?.estatura||''}"></div>
          <div><label>Peso</label><input name="peso" value="${p?.peso||''}"></div>
          <div><label>Tipo sangre</label><input name="tipo_sangre" value="${p?.tipo_sangre||''}"></div>
          <div><label>Operaciones</label><select name="operaciones"><option value="0">No</option><option value="1" ${p?.operaciones?'selected':''}>Sí</option></select></div>
          <div style="grid-column:1/-1"><label>Dirección</label><input name="direccion" value="${p?.direccion||''}"></div>
          <div><label>Foto</label><input type="file" accept="image/*" onchange="previewPhoto(event)"><img id="photo-preview" class="photo-preview ${currentPhotoBase64?'':'hidden'}" src="${currentPhotoBase64||''}"></div>
          <div><label>Próxima cita</label><input name="proxima_cita" type="date" value="${p?.proxima_cita||''}"></div>
        </div>
      </div>

      <div class="form-section">
        <h3>Tratamiento y Precio</h3>
        <div class="form-grid">
          <div style="grid-column:1/-1">
            <label>Seleccionar tratamiento</label>
            <select id="treatment-select" onchange="onTreatmentChange()">
              <option value="">-- Manual o sin tratamiento --</option>
              ${treatmentOptions}
            </select>
          </div>
          <div><label>Nombre del tratamiento</label><input name="tratamiento" id="tratamiento-input" value="${p?.tratamiento||''}"></div>
          <div><label>Precio total</label><input name="precio_total" id="precio-input" type="number" step="0.01" value="${p?.precio_total||0}"></div>
          <div><label>Sesiones del paquete</label><input name="paquete_sesiones" id="sesiones-input" type="number" value="${p?.paquete_sesiones||10}"></div>
          <input type="hidden" name="treatment_id" id="treatment-id-input" value="${p?.treatment_id||''}">
        </div>
      </div>

      <div class="form-section">
        <h3>Datos clínicos</h3>
        <div class="checkbox-group">
          ${clinicos.map(([k,l]) => `<label class="checkbox-item"><input type="checkbox" name="${k}" ${p&&p[k]?'checked':''}> ${l}</label>`).join('')}
        </div>
      </div>

      <div class="form-section">
        <h3>Medidas (cm)</h3>
        <table class="medidas-table"><thead><tr><th>Zona</th><th>Inicio</th><th>Medio</th><th>Final</th></tr></thead><tbody>${medidasRows}</tbody></table>
      </div>

      <div class="form-section">
        <h3>Diagnóstico</h3>
        <textarea name="diagnostico">${p?.diagnostico||''}</textarea>
        <label class="checkbox-item" style="margin-top:1rem;"><input type="checkbox" name="consentimiento" ${p?.consentimiento?'checked':''}> Consentimiento firmado</label>
      </div>

      <button type="submit" style="margin-top:1rem;">${isEdit?'Guardar cambios':'Crear paciente'}</button>
    </form>
  `;
}

function onTreatmentChange() {
  const sel = document.getElementById('treatment-select');
  const opt = sel.selectedOptions[0];
  if (opt && opt.value) {
    document.getElementById('tratamiento-input').value = opt.dataset.nombre;
    document.getElementById('precio-input').value = opt.dataset.precio;
    document.getElementById('sesiones-input').value = opt.dataset.sesiones;
    document.getElementById('treatment-id-input').value = opt.value;
  }
}

function previewPhoto(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    currentPhotoBase64 = ev.target.result;
    const img = document.getElementById('photo-preview');
    img.src = currentPhotoBase64;
    img.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

function cancelForm() {
  formSection.classList.add('hidden');
  listSection.classList.remove('hidden');
  currentPhotoBase64 = null;
}

async function savePatient(e, id) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const data = {};
  for (const [k,v] of fd.entries()) {
    if (k.startsWith('med_')) continue;
    data[k] = e.target.elements[k]?.type === 'checkbox' ? e.target.elements[k].checked : v;
  }
  const medidas = {};
  ['busto','cadera','cintura','brazo_d','brazo_i','abdomen','muslo_de','muslo_iz','pantorrilla_de','pantorrilla_iz'].forEach(key => {
    medidas[key] = { inicio: fd.get(`med_${key}_inicio`)||'', medio: fd.get(`med_${key}_medio`)||'', final: fd.get(`med_${key}_final`)||'' };
  });
  data.medidas = medidas;
  data.foto = currentPhotoBase64 || null;
  data.precio_total = parseFloat(data.precio_total) || 0;
  data.paquete_sesiones = parseInt(data.paquete_sesiones) || 10;
  data.treatment_id = data.treatment_id || null;

  ['cardiacas','hematologicas','tabaco','renales','neurologicas','alcohol','circulacion','presion','drogas','pulmonares','piel','biopolimeros','digestivas','convulsiones','hepatitis','endocrinas','marcapaso','operaciones','consentimiento'].forEach(k => {
    if (data[k] === undefined) data[k] = false;
  });

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/patients/${id}` : '/api/patients';
  const res = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) });
  if (res.ok) {
    formSection.classList.add('hidden');
    listSection.classList.remove('hidden');
    currentPhotoBase64 = null;
    loadPatients();
    alert('Guardado correctamente');
  } else alert('Error al guardar');
}

// Botón de tratamientos en la lista
document.addEventListener('DOMContentLoaded', () => {
  const toolbar = document.querySelector('.toolbar');
  if (toolbar) {
    const btn = document.createElement('button');
    btn.textContent = 'Tratamientos';
    btn.className = 'secondary';
    btn.onclick = showTreatments;
    toolbar.appendChild(btn);
  }
});

checkAuth();
