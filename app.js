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
let products = [];
let therapists = [];

async function checkAuth() {
  try {
    const res = await fetch('/api/me');
    const data = await res.json();
    if (data.role === 'admin') showApp();
    else if (data.role === 'therapist') showTherapistApp(data);
  } catch (e) {}
}

async function doLogin() {
  const password = document.getElementById('login-password').value;
  const res = await fetch('/api/login', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ password })
  });
  if (res.ok) showApp();
  else document.getElementById('login-error').textContent = 'Contraseña incorrecta';
}

async function doTherapistLogin() {
  const usuario = document.getElementById('therapist-usuario').value;
  const pin = document.getElementById('therapist-pin').value;
  const res = await fetch('/api/login-therapist', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ usuario, pin })
  });
  if (res.ok) {
    const data = await res.json();
    showTherapistApp(data);
  } else {
    document.getElementById('login-error').textContent = 'Usuario o PIN incorrecto';
  }
}

function toggleLogin() {
  const type = document.querySelector('input[name="login-type"]:checked').value;
  document.getElementById('admin-login').classList.toggle('hidden', type !== 'admin');
  document.getElementById('therapist-login').classList.toggle('hidden', type !== 'therapist');
  document.getElementById('login-error').textContent = '';
}

function showTherapistApp(data) {
  loginScreen.classList.add('hidden');
  appDiv.classList.remove('hidden');
  document.querySelector('header .search-box').style.display = 'none';
  
  // Forzar el toolbar con el botón
  const toolbar = document.querySelector('.toolbar');
  if (toolbar) {
    toolbar.innerHTML = `
      <h2>Hola ${data.name}</h2>
      <div style="display:flex;gap:0.5rem;">
        <button class="secondary" onclick="showMyReport()" style="background:#2e7d32;color:white;font-weight:bold;">Ver mis registros de la semana</button>
        <button class="secondary" onclick="doLogout()">Salir</button>
      </div>
    `;
  }
  showDailyFormForTherapist(data.id, data.name);
}

function showMyReport() {
  // Calcular lunes y domingo de la semana actual
  const today = new Date();
  const day = today.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const start = monday.toISOString().slice(0,10);
  const end = sunday.toISOString().slice(0,10);

  fetch(`/api/reports/my-attentions?start=${start}&end=${end}`)
    .then(r => r.json())
    .then(data => {
      formSection.innerHTML = `
        <div class="toolbar">
          <h2>Mis registros de la semana<br><small>${start} al ${end}</small></h2>
          <button onclick="showDailyFormForTherapist(0,'')">← Volver al formulario</button>
        </div>
        <table class="medidas-table">
          <thead><tr><th>Fecha</th><th>Paciente</th><th>Tratamiento</th><th>Monto</th></tr></thead>
          <tbody>${(data.attentions||[]).map(a => `<tr><td>${a.fecha}</td><td>${a.paciente||'-'}</td><td>${a.tratamiento||'-'}</td><td>$${a.monto||0}</td></tr>`).join('') || '<tr><td colspan="4">Sin registros esta semana</td></tr>'}</tbody>
        </table>
        <p style="font-size:1.3rem;margin-top:1rem;"><strong>Total a cobrar esta semana: $${data.total || 0}</strong></p>
      `;
    });
}

async function showDailyFormForTherapist(therapistId, therapistName) {
  await loadTreatments();
  const patientsRes = await fetch('/api/patients');
  const patientsList = await patientsRes.json();
  const treatmentOpts = treatments.filter(t => t.activo !== 0).map(t => `<option value="${t.id}" data-pago="${t.pago_masajista||0}">${t.nombre}</option>`).join('');
  const patientOpts = patientsList.map(p => `<option value="${p.id}">${p.nombre} ${p.apellido||''}</option>`).join('') + '<option value="otro">Otro (escribir nombre)</option>';

  formSection.innerHTML = `
    <div style="margin-bottom:1rem;">
      <button class="secondary" onclick="showMyReport()" style="background:#2e7d32;color:white;">Ver mis registros de esta semana</button>
    </div>
    <form onsubmit="saveAttention(event)" class="form-section">
      <input type="hidden" name="therapist_id" value="${therapistId}">
      <div class="form-grid">
        <div><label>Fecha *</label><input name="fecha" type="date" value="${new Date().toISOString().slice(0,10)}" required></div>
        <div><label>Terapeuta</label><input value="${therapistName}" disabled></div>
        <div><label>Paciente *</label>
          <select name="patient_id" id="patient-select" required onchange="toggleOtroPaciente()">
            <option value="">-- Elige --</option>
            ${patientOpts}
          </select>
          <input type="text" name="paciente_otro" id="paciente-otro" placeholder="Escribe el nombre" style="display:none;margin-top:0.5rem;">
        </div>
        <div><label>Servicio realizado *</label>
          <select name="treatment_id" id="treatment-select" required onchange="updateMonto()">
            <option value="">-- Elige --</option>
            ${treatmentOpts}
          </select>
        </div>
        <div><label>Monto a cancelar</label>
          <input name="monto" id="monto-input" type="number" step="0.01" readonly>
        </div>
      </div>
      <button type="submit" style="margin-top:1rem;">Registrar atención</button>
    </form>
    <p id="attention-msg" style="color:#2e7d32;margin-top:1rem;"></p>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

function showApp() {
  loginScreen.classList.add('hidden');
  appDiv.classList.remove('hidden');
  loadTreatments();
  loadProducts();
  loadPatients();
}

async function doLogout() { await fetch('/api/logout', {method:'POST'}); location.reload(); }

document.getElementById('login-password')?.addEventListener('keypress', e => { if (e.key==='Enter') doLogin(); });
searchInput?.addEventListener('input', () => loadPatients(searchInput.value));

async function loadTreatments() { treatments = await (await fetch('/api/treatments')).json(); }
async function loadProducts() { products = await (await fetch('/api/products')).json(); }

async function loadPatients(q = '') {
  const res = await fetch(`/api/patients?q=${encodeURIComponent(q)}`);
  if (res.status === 401) return location.reload();
  const data = await res.json();
  patientsList.innerHTML = data.length === 0
    ? '<p style="color:#666;padding:1rem;">No se encontraron pacientes.</p>'
    : data.map(p => `
      <div class="card" onclick="showDetail(${p.id})">
        <div style="display:flex;align-items:center;gap:1rem;">
          ${p.foto ? `<img src="${p.foto}" class="patient-photo">` : '<div class="patient-photo" style="background:#eee;"></div>'}
          <div class="info">
            <strong>${p.nombre} ${p.apellido||''}</strong>
            <div class="meta">
              Cuenta: $${(p.total_cuenta||0).toFixed(0)} · Pagado: $${(p.pagado||0).toFixed(0)} · Falta: $${(p.falta_pagar||0).toFixed(0)}
              ${p.proxima_cita ? '<br>Cita: '+p.proxima_cita : ''}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:0.5rem;align-items:center;">
          <button class="small" onclick="event.stopPropagation(); editPatient(${p.id})">Editar</button>
          <div class="badge">${p.sesiones_realizadas||0} ses.</div>
        </div>
      </div>
    `).join('');
}

async function showDetail(id) {
  currentPatientId = id;
  const p = await (await fetch(`/api/patients/${id}`)).json();

  const zonas = ['Cintura','Abdomen','Cadera','Brazo D','Brazo I','Muslo De','Muslo Iz','Pantorrilla De','Pantorrilla Iz','Peso'];
  const medidasHtml = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g,'_');
    const m = p.medidas[key] || {};
    const perdida = (parseFloat(m.inicio)||0) - (parseFloat(m.final)||0);
    return `<tr><td>${z}</td><td>${m.inicio||'-'}</td><td>${m.final||'-'}</td><td style="font-weight:bold;color:#2e7d32;">${perdida>0?perdida.toFixed(1):'-'}</td></tr>`;
  }).join('');

  detailSection.innerHTML = `
    <div class="detail-header">
      <div style="display:flex;gap:1rem;align-items:flex-start;">
        ${p.foto ? `<img src="${p.foto}" class="detail-photo">` : ''}
        <div>
          <button class="secondary" onclick="hideDetail()">← Volver</button>
          <h2 style="margin:0.5rem 0;">${p.nombre} ${p.apellido||''}</h2>
          <div style="font-size:1.3rem;">
            Total: <strong>$${(p.total_cuenta||0).toFixed(0)}</strong> · 
            Pagado: <strong style="color:#2e7d32">$${(p.pagado||0).toFixed(0)}</strong> · 
            Falta: <strong style="color:#c0392b">$${(p.falta_pagar||0).toFixed(0)}</strong>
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
      <h3>Tratamientos</h3>
      ${p.treatments.length===0?'<p>Sin tratamientos.</p>':p.treatments.map(t=>`
        <div class="session-row">
          <span><strong>${t.nombre}</strong> — $${t.precio} (${t.sesiones} ses.)</span>
          <button class="small danger" onclick="deletePatientTreatment(${t.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addTreatmentToPatient(event, ${p.id})">+ Agregar tratamiento</button>
    </div>

    <div class="form-section">
      <h3>Sesiones y Extras</h3>
      ${p.sessions.length===0?'<p>Sin sesiones.</p>':p.sessions.map(s=>`
        <div class="session-row">
          <span>
            ${s.es_extra ? '<strong>EXTRA</strong> ' : ''}<strong>Sesión ${s.numero || ''}</strong> — ${s.fecha || ''}
            ${s.tratamiento_nombre ? ` · ${s.tratamiento_nombre}` : ''}
            ${s.monto_extra ? ` ($${s.monto_extra})` : ''}
          </span>
          <button class="small danger" onclick="deleteSession(${s.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addSession(event, ${p.id}, false)">+ Marcar sesión</button>
      <button style="margin-top:0.5rem;" onclick="addSession(event, ${p.id}, true)">+ Agregar extra</button>
    </div>

    <div class="form-section">
      <h3>Productos</h3>
      ${p.products.length===0?'<p>Sin productos.</p>':p.products.map(pr=>`
        <div class="session-row">
          <span>${pr.nombre} x${pr.cantidad} — $${(pr.cantidad*pr.precio_unitario).toFixed(0)}</span>
          <button class="small danger" onclick="deletePatientProduct(${pr.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addProductToPatient(event, ${p.id})">+ Agregar producto</button>
    </div>

    <div class="form-section">
      <h3>Pagos / Abonos</h3>
      ${p.payments.length===0?'<p>Sin pagos.</p>':p.payments.map(pay=>`
        <div class="session-row">
          <span>${pay.fecha} — $${pay.monto}</span>
          <button class="small danger" onclick="deletePayment(${pay.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addPayment(event, ${p.id})">+ Registrar abono</button>
    </div>

    <div class="form-section">
      <h3>Medidas</h3>
      <table class="medidas-table">
        <thead><tr><th>Zona</th><th>Inicio</th><th>Final</th><th>Perdió</th></tr></thead>
        <tbody>${medidasHtml}</tbody>
      </table>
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

async function addTreatmentToPatient(event, patientId) {
  if (treatments.length === 0) return alert('Primero crea tratamientos');
  const options = treatments.map(t => 
    `<option value="${t.id}" data-nombre="${t.nombre}" data-precio="${t.precio}" data-sesiones="${t.sesiones}" data-ganancia="${t.ganancia_por_sesion||0}">
      ${t.nombre} — $${t.precio}
    </option>`
  ).join('');
  const formHtml = `
    <div class="form-section" id="add-treatment-form" style="margin-top:1rem;">
      <h3>Agregar tratamiento</h3>
      <form onsubmit="savePatientTreatment(event, ${patientId})">
        <select name="treatment_select" required>
          <option value="">-- Elige --</option>
          ${options}
        </select>
        <div style="margin-top:1rem;">
          <button type="submit">Agregar</button>
          <button type="button" class="secondary" onclick="document.getElementById('add-treatment-form').remove()">Cancelar</button>
        </div>
      </form>
    </div>
  `;
  event.target.insertAdjacentHTML('afterend', formHtml);
}

async function savePatientTreatment(e, patientId) {
  e.preventDefault();
  const select = e.target.querySelector('select');
  const opt = select.selectedOptions[0];
  if (!opt.value) return;
  await fetch(`/api/patients/${patientId}/treatments`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({
      treatment_id: opt.value,
      nombre: opt.dataset.nombre,
      precio: parseFloat(opt.dataset.precio),
      sesiones: parseInt(opt.dataset.sesiones),
      ganancia_por_sesion: parseFloat(opt.dataset.ganancia)
    })
  });
  showDetail(patientId);
}

async function deletePatientTreatment(id) {
  if (!confirm('¿Quitar este tratamiento de la paciente?')) return;
  await fetch(`/api/patient-treatments/${id}`, {method:'DELETE'});
  if (currentPatientId) showDetail(currentPatientId);
}

function addSession(event, patientId, isExtra) {
  fetch(`/api/patients/${patientId}`).then(r => r.json()).then(p => {
    const treatOptions = (p.treatments || []).map(t => `<option value="${t.id}">${t.nombre}</option>`).join('');
    const formHtml = `
      <div class="form-section" id="add-session-form" style="margin-top:1rem;">
        <h3>${isExtra ? 'Agregar extra' : 'Marcar sesión'}</h3>
        <form onsubmit="saveSession(event, ${patientId}, ${isExtra})">
          <div class="form-grid">
            <div><label>Fecha</label><input name="fecha" type="date" value="${new Date().toISOString().slice(0,10)}" required></div>
            ${isExtra 
              ? '<div><label>Monto extra</label><input name="monto_extra" type="number" step="0.01" required></div>'
              : '<div><label>Número</label><input name="numero" type="number" required></div>'
            }
            <div><label>Tratamiento</label>
              <select name="patient_treatment_id">
                <option value="">-- Opcional --</option>
                ${treatOptions}
              </select>
            </div>
          </div>
          <div style="margin-top:1rem;">
            <button type="submit">Guardar</button>
            <button type="button" class="secondary" onclick="document.getElementById('add-session-form').remove()">Cancelar</button>
          </div>
        </form>
      </div>
    `;
    event.target.insertAdjacentHTML('afterend', formHtml);
  });
}

async function saveSession(e, patientId, isExtra) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.es_extra = isExtra;
  data.monto_extra = parseFloat(data.monto_extra) || 0;
  data.numero = parseInt(data.numero) || 0;
  await fetch(`/api/patients/${patientId}/sessions`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  showDetail(patientId);
}

async function deleteSession(id) {
  if (!confirm('¿Quitar?')) return;
  await fetch(`/api/sessions/${id}`, {method:'DELETE'});
  if (currentPatientId) showDetail(currentPatientId);
}

async function addProductToPatient(event, patientId) {
  if (products.length === 0) return alert('No hay productos');
  const options = products.map(p => 
    `<option value="${p.id}" data-precio="${p.precio_venta}" data-stock="${p.cantidad}">${p.nombre} ($${p.precio_venta})</option>`
  ).join('');
  const formHtml = `
    <div class="form-section" id="add-product-form" style="margin-top:1rem;">
      <h3>Agregar producto</h3>
      <form onsubmit="savePatientProduct(event, ${patientId})">
        <select name="product_select" required>
          <option value="">-- Elige --</option>
          ${options}
        </select>
        <input type="number" name="cantidad" value="1" min="1" required style="margin-top:0.5rem;">
        <div style="margin-top:1rem;">
          <button type="submit">Agregar</button>
          <button type="button" class="secondary" onclick="document.getElementById('add-product-form').remove()">Cancelar</button>
        </div>
      </form>
    </div>
  `;
  event.target.insertAdjacentHTML('afterend', formHtml);
}

async function savePatientProduct(e, patientId) {
  e.preventDefault();
  const form = e.target;
  const select = form.querySelector('select');
  const opt = select.selectedOptions[0];
  const cantidad = parseInt(form.cantidad.value);
  if (cantidad > parseInt(opt.dataset.stock)) return alert('No hay suficiente stock');
  await fetch(`/api/patients/${patientId}/products`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({
      product_id: opt.value,
      cantidad,
      precio_unitario: parseFloat(opt.dataset.precio)
    })
  });
  await loadProducts();
  showDetail(patientId);
}

async function deletePatientProduct(id) {
  if (!confirm('¿Quitar producto?')) return;
  await fetch(`/api/patient-products/${id}`, {method:'DELETE'});
  await loadProducts();
  if (currentPatientId) showDetail(currentPatientId);
}

function addPayment(event, patientId) {
  const formHtml = `
    <div class="form-section" id="add-payment-form" style="margin-top:1rem;">
      <h3>Registrar abono</h3>
      <form onsubmit="savePayment(event, ${patientId})">
        <input name="monto" type="number" step="0.01" placeholder="Monto" required>
        <input name="fecha" type="date" value="${new Date().toISOString().slice(0,10)}" required>
        <div style="margin-top:1rem;">
          <button type="submit">Guardar</button>
          <button type="button" class="secondary" onclick="document.getElementById('add-payment-form').remove()">Cancelar</button>
        </div>
      </form>
    </div>
  `;
  event.target.insertAdjacentHTML('afterend', formHtml);
}

async function savePayment(e, patientId) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  await fetch(`/api/patients/${patientId}/payments`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  showDetail(patientId);
}

async function deletePayment(id) {
  if (!confirm('¿Eliminar pago?')) return;
  await fetch(`/api/payments/${id}`, {method:'DELETE'});
  if (currentPatientId) showDetail(currentPatientId);
}

async function deletePatient(id) {
  if (!confirm('¿Eliminar paciente?')) return;
  await fetch(`/api/patients/${id}`, {method:'DELETE'});
  hideDetail();
}

function downloadPDF(id) { window.open(`/api/patients/${id}/pdf`); }

async function showTreatments() {
  await loadTreatments();
  formSection.innerHTML = `
    <div class="toolbar"><h2>Tratamientos</h2><button onclick="hideModule()">← Volver</button></div>
    <div id="treatment-form-container"></div>
    <button onclick="showTreatmentForm()">+ Nuevo tratamiento</button>
    <div id="treatments-list" style="margin-top:1rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  renderTreatments();
}

function showTreatmentForm(editId = null) {
  const t = editId ? treatments.find(x => x.id === editId) : null;
  document.getElementById('treatment-form-container').innerHTML = `
    <div class="form-section">
      <h3>${t ? 'Editar' : 'Nuevo'} tratamiento</h3>
      <form onsubmit="saveTreatment(event, ${editId || 'null'})">
        <div class="form-grid">
          <div><label>Nombre *</label><input name="nombre" required value="${t?.nombre || ''}"></div>
          <div><label>Precio</label><input name="precio" type="number" step="0.01" value="${t?.precio || 0}"></div>
          <div><label>Sesiones</label><input name="sesiones" type="number" value="${t?.sesiones || 10}"></div>
          <div><label>Ganancia por sesión</label><input name="ganancia_por_sesion" type="number" step="0.01" value="${t?.ganancia_por_sesion || 0}"></div>
          <div><label>Pago a masajista</label><input name="pago_masajista" type="number" step="0.01" value="${t?.pago_masajista || 0}"></div>
        </div>
        <button type="submit">Guardar</button>
        <button type="button" class="secondary" onclick="document.getElementById('treatment-form-container').innerHTML=''">Cancelar</button>
      </form>
    </div>
  `;
}

async function saveTreatment(e, id) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/treatments/${id}` : '/api/treatments';
  await fetch(url, {
    method,
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  await loadTreatments();
  document.getElementById('treatment-form-container').innerHTML = '';
  renderTreatments();
}

function renderTreatments() {
  const list = document.getElementById('treatments-list');
  if (!list) return;
  list.innerHTML = treatments.length === 0
    ? '<p>No hay tratamientos.</p>'
    : treatments.map(t => `
      <div class="card" style="cursor:default;${t.activo===0?'opacity:0.6;':''}">
        <div>
          <strong>${t.nombre}</strong> ${t.activo===0?'(Inactivo)':''}
          <br><small>$${t.precio||0} · ${t.sesiones||0} ses · Ganancia $${t.ganancia_por_sesion||0} · Pago masajista $${t.pago_masajista||0}</small>
        </div>
        <div>
          <button class="small" onclick="showTreatmentForm(${t.id})">Editar</button>
          <button class="small" onclick="toggleTreatment(${t.id})">${t.activo?'Inactivar':'Activar'}</button>
          <button class="small danger" onclick="deleteTreatment(${t.id})">Eliminar</button>
        </div>
      </div>
    `).join('');
}

async function toggleTreatment(id) {
  await fetch(`/api/treatments/${id}/toggle`, { method: 'POST' });
  await loadTreatments();
  renderTreatments();
}

async function deleteTreatment(id) {
  const check = await fetch(`/api/treatments/${id}/check`);
  const info = await check.json();
  if (info.assigned > 0) {
    alert('No se puede eliminar.\nEstá asignado a ' + info.assigned + ' cliente(s).');
    return;
  }
  if (!confirm('¿Eliminar?')) return;
  await fetch(`/api/treatments/${id}`, { method: 'DELETE' });
  await loadTreatments();
  renderTreatments();
}

function showProducts() {
  formSection.innerHTML = `
    <div class="toolbar"><h2>Inventario</h2><button onclick="hideModule()">← Volver</button></div>
    <div id="product-form-container"></div>
    <button onclick="showProductForm()">+ Nuevo producto</button>
    <div id="products-list" style="margin-top:1rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  renderProducts();
}

function showProductForm() {
  document.getElementById('product-form-container').innerHTML = `
    <div class="form-section">
      <h3>Nuevo producto</h3>
      <form onsubmit="saveProduct(event)">
        <div class="form-grid">
          <div><label>Nombre *</label><input name="nombre" required></div>
          <div><label>Precio de venta</label><input name="precio_venta" type="number" step="0.01" value="0"></div>
          <div><label>Cantidad inicial</label><input name="cantidad" type="number" value="0"></div>
        </div>
        <button type="submit">Guardar producto</button>
        <button type="button" class="secondary" onclick="document.getElementById('product-form-container').innerHTML=''">Cancelar</button>
      </form>
    </div>
  `;
}

async function saveProduct(e) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  await fetch('/api/products', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  await loadProducts();
  document.getElementById('product-form-container').innerHTML = '';
  renderProducts();
}

function renderProducts() {
  document.getElementById('products-list').innerHTML = products.map(p => `
    <div class="card" style="cursor:default;">
      <div><strong>${p.nombre}</strong><br><small>Stock: ${p.cantidad} · $${p.precio_venta}</small></div>
      <div>
        <button class="small" onclick="showIncomeForm(${p.id})">+ Ingreso</button>
        <button class="small danger" onclick="deleteProduct(${p.id})">Eliminar</button>
      </div>
    </div>
  `).join('') || '<p>Sin productos</p>';
}

function showIncomeForm(id) {
  const prod = products.find(p => p.id === id);
  document.getElementById('product-form-container').innerHTML = `
    <div class="form-section">
      <h3>Ingreso de ${prod?.nombre || 'producto'}</h3>
      <form onsubmit="saveIncome(event, ${id})">
        <div class="form-grid">
          <div><label>Cantidad *</label><input name="cantidad" type="number" required min="1"></div>
          <div><label>Fecha</label><input name="fecha" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
          <div style="grid-column:1/-1"><label>Notas</label><input name="notas"></div>
        </div>
        <button type="submit">Registrar ingreso</button>
        <button type="button" class="secondary" onclick="document.getElementById('product-form-container').innerHTML=''">Cancelar</button>
      </form>
    </div>
  `;
}

async function saveIncome(e, id) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  await fetch(`/api/products/${id}/income`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  await loadProducts();
  document.getElementById('product-form-container').innerHTML = '';
  renderProducts();
}

async function deleteProduct(id) {
  if (!confirm('¿Eliminar?')) return;
  await fetch(`/api/products/${id}`, {method:'DELETE'});
  await loadProducts();
  renderProducts();
}

function showWeeklyReport() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const start = monday.toISOString().slice(0,10);
  const end = sunday.toISOString().slice(0,10);

  formSection.innerHTML = `
    <div class="toolbar"><h2>Resumen semanal</h2><button onclick="hideModule()">← Volver</button></div>
    <div style="display:flex;gap:1rem;margin-bottom:1rem;flex-wrap:wrap;align-items:end;">
      <div><label>Desde</label><input type="date" id="week-start" value="${start}"></div>
      <div><label>Hasta</label><input type="date" id="week-end" value="${end}"></div>
      <button onclick="loadWeeklyReport()">Consultar</button>
    </div>
    <div id="weekly-result">Cargando...</div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  loadWeeklyReport();
}

async function loadWeeklyReport() {
  const start = document.getElementById('week-start')?.value || '2000-01-01';
  const end = document.getElementById('week-end')?.value || '2099-12-31';
  try {
    const res = await fetch(`/api/reports/weekly?start=${start}&end=${end}`);
    const data = await res.json();

    document.getElementById('weekly-result').innerHTML = `
      <table class="medidas-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Tratamiento</th>
            <th>Masajista</th>
            <th>Sesiones</th>
            <th>Ganancia</th>
          </tr>
        </thead>
        <tbody>
          ${data.length === 0 ? '<tr><td colspan="5">Sin datos en este rango</td></tr>' : data.map(r => `
            <tr>
              <td>${r.fecha || ''}</td>
              <td>${r.tratamiento || ''}</td>
              <td>${r.masajista || ''}</td>
              <td>${r.cantidad_sesiones || 0}</td>
              <td>$${(r.ganancia_total || 0).toFixed(0)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <p style="margin-top:1rem;"><strong>Total ganancia: $${data.reduce((s,r)=>s+(r.ganancia_total||0),0).toFixed(0)}</strong></p>
    `;
  } catch (e) {
    document.getElementById('weekly-result').innerHTML = '<p>Error al cargar el reporte</p>';
  }
}
  const today = new Date();
  const start = new Date(today.setDate(today.getDate() - today.getDay() + 1)).toISOString().slice(0,10);
  const end = new Date(today.setDate(today.getDate() + 6)).toISOString().slice(0,10);

  formSection.innerHTML = `
    <div class="toolbar"><h2>Resumen semanal</h2><button onclick="hideModule()">← Volver</button></div>
    <div style="display:flex;gap:1rem;margin-bottom:1rem;flex-wrap:wrap;">
      <div><label>Desde</label><input type="date" id="week-start" value="${start}"></div>
      <div><label>Hasta</label><input type="date" id="week-end" value="${end}"></div>
      <div style="align-self:end;"><button onclick="loadWeeklyReport()">Consultar</button></div>
    </div>
    <div id="weekly-result"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  loadWeeklyReport();
}

async function loadWeeklyReport() {
  const start = document.getElementById('week-start').value;
  const end = document.getElementById('week-end').value;
  const res = await fetch(`/api/reports/weekly?start=${start}&end=${end}`);
  const data = await res.json();

  document.getElementById('weekly-result').innerHTML = `
    <table class="medidas-table">
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Tratamiento</th>
          <th>Masajista</th>
          <th>Sesiones</th>
          <th>Ganancia</th>
        </tr>
      </thead>
      <tbody>
        ${data.map(r => `
          <tr>
            <td>${r.fecha || ''}</td>
            <td>${r.tratamiento || ''}</td>
            <td>${r.masajista || ''}</td>
            <td>${r.cantidad_sesiones || 0}</td>
            <td>$${(r.ganancia_total||0).toFixed(0)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    <p style="margin-top:1rem;"><strong>Total ganancia: $${data.reduce((s,r)=>s+(r.ganancia_total||0),0).toFixed(0)}</strong></p>
  `;
}

function hideModule() {
  formSection.classList.add('hidden');
  listSection.classList.remove('hidden');
}

function showNewForm() { currentPhotoBase64 = null; renderForm(); listSection.classList.add('hidden'); formSection.classList.remove('hidden'); }

async function editPatient(id) {
  const p = await (await fetch(`/api/patients/${id}`)).json();
  currentPhotoBase64 = p.foto;
  renderForm(p);
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

function renderForm(p = null) {
  const zonas = ['Cintura','Abdomen','Cadera','Brazo D','Brazo I','Muslo De','Muslo Iz','Pantorrilla De','Pantorrilla Iz','Peso'];
  const medidasRows = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g,'_');
    const m = p?.medidas?.[key] || {};
    return `<tr><td>${z}</td><td><input name="med_${key}_inicio" value="${m.inicio||''}"></td><td><input name="med_${key}_final" value="${m.final||''}"></td></tr>`;
  }).join('');

  const clinicos = [
    ['cardiacas','E. Cardiacas'],['hematologicas','E. Hematológicas'],['tabaco','Tabaco'],
    ['renales','E. Renales'],['neurologicas','E. Neurológicas'],['alcohol','Alcohol'],
    ['circulacion','E. Circulación'],['presion','E. de Presión'],['drogas','Drogas'],
    ['pulmonares','E. Pulmonares'],['piel','Problemas de piel'],['biopolimeros','Biopolímeros'],
    ['digestivas','E. Digestivas'],['convulsiones','Convulsiones'],['hepatitis','Hepatitis'],
    ['endocrinas','E. Endocrinas'],['marcapaso','Marcapaso'],
    ['quemadores','Quemadores'],['fuma','Fuma']
  ];

  formSection.innerHTML = `
    <div class="toolbar"><h2>${p?'Editar':'Nueva'} paciente</h2><button class="secondary" onclick="cancelForm()">Cancelar</button></div>
    <form onsubmit="savePatient(event, ${p?p.id:'null'})">
      <div class="form-section">
        <h3>Datos del paciente</h3>
        <div class="form-grid">
          <div><label>Nombre *</label><input name="nombre" required value="${p?.nombre||''}"></div>
          <div><label>Apellido</label><input name="apellido" value="${p?.apellido||''}"></div>
          <div><label>Teléfono</label><input name="telefono" value="${p?.telefono||''}"></div>
          <div><label>Cédula</label><input name="cedula" value="${p?.cedula||''}"></div>
          <div><label>Sexo</label>
            <select name="sexo">
              <option value="">-</option>
              <option value="F" ${p?.sexo==='F'?'selected':''}>Femenino</option>
              <option value="M" ${p?.sexo==='M'?'selected':''}>Masculino</option>
            </select>
          </div>
          <div><label>Edad</label><input name="edad" type="number" value="${p?.edad||''}"></div>
          <div><label>Estatura</label><input name="estatura" value="${p?.estatura||''}"></div>
          <div><label>Peso</label><input name="peso" value="${p?.peso||''}"></div>
          <div><label>Tipo de sangre</label><input name="tipo_sangre" value="${p?.tipo_sangre||''}"></div>
          <div><label>Operaciones</label>
            <select name="operaciones">
              <option value="0" ${!p?.operaciones?'selected':''}>No</option>
              <option value="1" ${p?.operaciones?'selected':''}>Sí</option>
            </select>
          </div>
          <div style="grid-column:1/-1"><label>Dirección</label><input name="direccion" value="${p?.direccion||''}"></div>
          <div><label>Próxima cita</label><input name="proxima_cita" type="date" value="${p?.proxima_cita||''}"></div>
          <div><label>Foto</label><input type="file" accept="image/*" onchange="previewPhoto(event)"><img id="photo-preview" class="photo-preview ${currentPhotoBase64?'':'hidden'}" src="${currentPhotoBase64||''}"></div>
        </div>
      </div>

      <div class="form-section">
        <h3>Datos clínicos (marca los que apliquen)</h3>
        <div class="checkbox-group">
          ${clinicos.map(([k,l]) => `<label class="checkbox-item"><input type="checkbox" name="${k}" ${p&&p[k]?'checked':''}> ${l}</label>`).join('')}
        </div>
      </div>

      <div class="form-section">
        <h3>Medidas (Inicio / Final)</h3>
        <table class="medidas-table"><thead><tr><th>Zona</th><th>Inicio</th><th>Final</th></tr></thead><tbody>${medidasRows}</tbody></table>
      </div>

      <div class="form-section">
        <h3>Consentimiento</h3>
        <div style="background:#f8f9fa;padding:1rem;border-radius:8px;font-size:0.9rem;line-height:1.5;margin-bottom:1rem;">
          <p><strong>YO ______________________________ certifico que se me ha explicado los cuidados que debo seguir al guía que la guía nutricional proporcionada, para garantizar el éxito del tratamiento, por ello y por que comprendo la información que se me han facilitado y por que he consultado las dudas que me han surgido entorno a este tratamiento DOY MI CONSENTIMIENTO para que se aplique el mismo, teniendo el conocimiento de dicho tratamiento puede generar hematomas y molestias por los primeros días.</strong></p>
          <p>ENTIENDO QUE TODOS LOS PAGOS PARA EL TRATAMIENTO MENCIONADO NO SON REEMBOLSABLES.</p>
          <p>CERTIFICO QUE HE LEÍDO Y ENTENDIDO PERFECTAMENTE EL CONTENIDO DE ESTA AUTORIZACIÓN.</p>
          <ul>
            <li>Las cancelaciones de citas se realizan por lo menos 24 hrs antes de la fecha pautada, en caso de no confirmar su cita y no asistir a la sesión, se tomará como realizada.</li>
            <li>El tiempo máximo de espera es 20 minutos tomando en cuenta que dicho tiempo se le descontará de su sesión.</li>
            <li>El tiempo de vigencia de los paquetes adquiridos es de 1 mes.</li>
          </ul>
          <p style="text-align:center;font-style:italic;">“el valor del tiempo es el secreto mejor guardado de la gente EXITOSA”</p>
        </div>
        <label class="checkbox-item">
          <input type="checkbox" name="consentimiento" ${p?.consentimiento?'checked':''}> La paciente ha leído y acepta el consentimiento
        </label>
        <div style="margin-top:1rem;">
          <label>Nombre para la firma</label>
          <input name="nombre_firma" value="${p?.nombre_firma||''}" placeholder="Nombre completo de la paciente">
        </div>
      </div>

      <button type="submit" style="margin-top:1rem;">Guardar</button>
    </form>
  `;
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

function cancelForm() { formSection.classList.add('hidden'); listSection.classList.remove('hidden'); }

async function savePatient(e, id) {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const data = {};

  for (const [key, value] of fd.entries()) {
    if (key.startsWith('med_')) continue;
    data[key] = form.elements[key]?.type === 'checkbox' ? form.elements[key].checked : value;
  }

  const medidas = {};
  ['cintura','abdomen','cadera','brazo_d','brazo_i','muslo_de','muslo_iz','pantorrilla_de','pantorrilla_iz','peso'].forEach(key => {
    medidas[key] = { inicio: fd.get(`med_${key}_inicio`)||'', final: fd.get(`med_${key}_final`)||'' };
  });
  data.medidas = medidas;
  data.foto = currentPhotoBase64 || null;

  ['cardiacas','hematologicas','tabaco','renales','neurologicas','alcohol','circulacion','presion','drogas','pulmonares','piel','biopolimeros','digestivas','convulsiones','hepatitis','endocrinas','marcapaso','quemadores','fuma','operaciones','consentimiento'].forEach(k => {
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
  } else {
    const err = await res.json().catch(() => ({}));
    alert('Error al guardar: ' + (err.error || 'Revisa los datos'));
  }
}

function showTherapists() {
  formSection.innerHTML = `
    <div class="toolbar"><h2>Terapeutas</h2><button onclick="hideModule()">← Volver</button></div>
    <div id="therapist-form-container"></div>
    <button onclick="showTherapistForm()">+ Nueva</button>
    <div id="therapists-list" style="margin-top:1rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  loadTherapists().then(renderTherapists);
}

async function loadTherapists() {
  therapists = await (await fetch('/api/therapists')).json();
}

function renderTherapists() {
  const list = document.getElementById('therapists-list');
  if (!list) return;
  list.innerHTML = therapists.map(t => `
    <div class="card" style="cursor:default;">
      <div><strong>${t.nombre}</strong> ${t.activo ? '(Activa)' : '(Inactiva)'} ${t.usuario ? `<br><small>Usuario: ${t.usuario}</small>` : ''}</div>
      <div>
        <button class="small" onclick="editTherapist(${t.id})">Editar</button>
        <button class="small" onclick="toggleTherapist(${t.id}, ${t.activo ? 0 : 1})">${t.activo ? 'Desactivar' : 'Activar'}</button>
        <button class="small danger" onclick="deleteTherapist(${t.id})">Eliminar</button>
      </div>
    </div>
  `).join('') || '<p>Sin terapeutas</p>';
}

function editTherapist(id) {
  const t = therapists.find(x => x.id === id);
  if (!t) return;
  document.getElementById('therapist-form-container').innerHTML = `
    <div class="form-section">
      <h3>Editar terapeuta</h3>
      <form onsubmit="updateTherapist(event, ${id})">
        <label>Nombre</label>
        <input name="nombre" required value="${t.nombre || ''}">
        <label>Usuario</label>
        <input name="usuario" required value="${t.usuario || ''}">
        <label>PIN</label>
        <input name="pin" required value="${t.pin || ''}">
        <div style="margin-top:1rem;">
          <button type="submit">Guardar cambios</button>
          <button type="button" class="secondary" onclick="document.getElementById('therapist-form-container').innerHTML=''">Cancelar</button>
        </div>
      </form>
    </div>
  `;
}

async function updateTherapist(e, id) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.activo = therapists.find(t => t.id === id)?.activo ?? 1;
  await fetch(`/api/therapists/${id}`, {
    method: 'PUT',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  await loadTherapists();
  document.getElementById('therapist-form-container').innerHTML = '';
  renderTherapists();
}

function showTherapistForm() {
  document.getElementById('therapist-form-container').innerHTML = `
    <div class="form-section">
      <h3>Nueva terapeuta</h3>
      <form onsubmit="saveTherapist(event)">
        <label>Nombre</label>
        <input name="nombre" required>
        <label>Usuario (para entrar)</label>
        <input name="usuario" required>
        <label>PIN</label>
        <input name="pin" value="1234" required>
        <div style="margin-top:1rem;">
          <button type="submit">Guardar</button>
          <button type="button" class="secondary" onclick="document.getElementById('therapist-form-container').innerHTML=''">Cancelar</button>
        </div>
      </form>
    </div>
  `;
}

async function saveTherapist(e) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  await fetch('/api/therapists', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  await loadTherapists();
  document.getElementById('therapist-form-container').innerHTML = '';
  renderTherapists();
}

async function toggleTherapist(id, activo) {
  const t = therapists.find(x => x.id === id);
  await fetch(`/api/therapists/${id}`, {
    method: 'PUT',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ nombre: t.nombre, pin: t.pin, activo })
  });
  await loadTherapists();
  renderTherapists();
}

async function deleteTherapist(id) {
  if (!confirm('¿Eliminar?')) return;
  await fetch(`/api/therapists/${id}`, {method:'DELETE'});
  await loadTherapists();
  renderTherapists();
}

async function showDailyForm() {
  await Promise.all([loadTherapists(), loadTreatments()]);
  const patientsRes = await fetch('/api/patients');
  const patientsList = await patientsRes.json();
  const activeTherapists = therapists.filter(t => t.activo);
  const therapistOpts = activeTherapists.map(t => `<option value="${t.id}">${t.nombre}</option>`).join('');
  const patientOpts = patientsList.map(p => `<option value="${p.id}">${p.nombre} ${p.apellido||''}</option>`).join('') + '<option value="otro">Otro (escribir nombre)</option>';
  const treatmentOpts = treatments.filter(t => t.activo !== 0).map(t => `<option value="${t.id}" data-pago="${t.pago_masajista||0}">${t.nombre}</option>`).join('');

  formSection.innerHTML = `
    <div class="toolbar"><h2>Registro de atenciones</h2><button onclick="hideModule()">← Volver</button></div>
    <form onsubmit="saveAttention(event)" class="form-section">
      <div class="form-grid">
        <div><label>Fecha</label><input name="fecha" type="date" value="${new Date().toISOString().slice(0,10)}" required></div>
        <div><label>Terapeuta</label>
          <select name="therapist_id" required><option value="">-- Elige --</option>${therapistOpts}</select>
        </div>
        <div><label>Paciente</label>
          <select name="patient_id" required><option value="">-- Elige --</option>${patientOpts}</select>
        </div>
        <div><label>Servicio</label>
          <select name="treatment_id" id="treatment-select" required onchange="updateMonto()">
            <option value="">-- Elige --</option>${treatmentOpts}
          </select>
        </div>
        <div><label>Monto</label><input name="monto" id="monto-input" type="number" step="0.01" readonly></div>
      </div>
      <button type="submit">Registrar</button>
    </form>
    <p id="attention-msg" style="color:#2e7d32;"></p>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

function updateMonto() {
  const sel = document.getElementById('treatment-select');
  if (!sel) return;
  const opt = sel.options[sel.selectedIndex];
  const monto = opt ? parseFloat(opt.getAttribute('data-pago')) || 0 : 0;
  const input = document.getElementById('monto-input');
  if (input) input.value = monto;
}

function toggleOtroPaciente() {
  const sel = document.getElementById('patient-select');
  const input = document.getElementById('paciente-otro');
  if (!sel || !input) return;
  if (sel.value === 'otro') {
    input.style.display = 'block';
    input.required = true;
  } else {
    input.style.display = 'none';
    input.required = false;
    input.value = '';
  }
}

async function saveAttention(e) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.monto = parseFloat(data.monto) || 0;

  // Si eligió "otro", guardar el nombre escrito en un campo extra
  if (data.patient_id === 'otro') {
    data.patient_id = null;
    data.paciente_nombre = data.paciente_otro || 'Sin nombre';
  }

  const res = await fetch('/api/attentions', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(data)
  });
  if (res.ok) {
    document.getElementById('attention-msg').textContent = 'Atención registrada correctamente';
    e.target.reset();
    const input = document.getElementById('paciente-otro');
    if (input) input.style.display = 'none';
    const monto = document.getElementById('monto-input');
    if (monto) monto.value = '';
  }
}

function showTherapistReport() {
  formSection.innerHTML = `
    <div class="toolbar">
      <h2>Pago a masajistas</h2>
      <button onclick="hideModule()">← Volver</button>
    </div>
    <div class="form-section" style="max-width:500px;">
      <div class="form-grid">
        <div>
          <label>Fecha inicio</label>
          <input type="date" id="report-start" value="${new Date(Date.now()-7*86400000).toISOString().slice(0,10)}">
        </div>
        <div>
          <label>Fecha fin</label>
          <input type="date" id="report-end" value="${new Date().toISOString().slice(0,10)}">
        </div>
      </div>
      <button style="margin-top:1rem;" onclick="loadTherapistReport()">Consultar</button>
    </div>
    <div id="therapist-report-content" style="margin-top:1.5rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

function loadTherapistReport() {
  const start = document.getElementById('report-start').value;
  const end = document.getElementById('report-end').value;
  if (!start || !end) return alert('Selecciona ambas fechas');

  fetch(`/api/reports/therapists-weekly?start=${start}&end=${end}`)
    .then(r => r.json())
    .then(data => {
      const total = data.reduce((s, r) => s + (r.total_a_pagar || 0), 0);
      document.getElementById('therapist-report-content').innerHTML = `
        <h3>Resultado del ${start} al ${end}</h3>
        <table class="medidas-table">
          <thead><tr><th>Terapeuta</th><th>Atenciones</th><th>Total a pagar</th></tr></thead>
          <tbody>
            ${data.length === 0 
              ? '<tr><td colspan="3">Sin atenciones en este rango</td></tr>'
              : data.map(r => `<tr><td>${r.terapeuta}</td><td>${r.cantidad}</td><td>$${Number(r.total_a_pagar||0).toFixed(0)}</td></tr>`).join('')
            }
          </tbody>
        </table>
        <p style="font-size:1.2rem;margin-top:1rem;"><strong>Total general: $${total.toFixed(0)}</strong></p>
      `;
    });
}

document.addEventListener('DOMContentLoaded', () => {
  const toolbar = document.querySelector('.toolbar');
  if (toolbar && !document.querySelector('.toolbar button[onclick*="showProducts"]')) {
    const div = document.createElement('div');
    div.innerHTML = `
      <button class="secondary" onclick="showProducts()">Inventario</button>
      <button class="secondary" onclick="showTherapists()">Terapeutas</button>
      <button class="secondary" onclick="showDailyForm()">Registro atenciones</button>
      <button class="secondary" onclick="showTherapistReport()">Pago masajistas</button>
      <button class="secondary" onclick="showWeeklyReport()">Resumen semanal</button>
    `;
    toolbar.appendChild(div);
  }
});

checkAuth();
