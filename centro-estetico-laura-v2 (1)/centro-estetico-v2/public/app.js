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

async function checkAuth() {
  try {
    const res = await fetch('/api/me');
    if ((await res.json()).loggedIn) showApp();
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
        <div class="badge">${p.sesiones_realizadas||0} ses.</div>
      </div>
    `).join('');
}

async function showDetail(id) {
  currentPatientId = id;
  const p = await (await fetch(`/api/patients/${id}`)).json();

  const zonas = ['Busto','Cadera','Cintura','Brazo D','Brazo I','Abdomen','Muslo De','Muslo Iz','Pantorrilla De','Pantorrilla Iz'];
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
          <span><strong>${t.nombre}</strong> — $${t.precio} (${t.sesiones} ses. · ganancia $${t.ganancia_por_sesion||0}/ses)</span>
          <button class="small danger" onclick="deletePatientTreatment(${t.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addTreatmentToPatient(${p.id})">+ Agregar tratamiento</button>
    </div>

    <div class="form-section">
      <h3>Sesiones y Extras</h3>
      ${p.sessions.length===0?'<p>Sin sesiones.</p>':p.sessions.map(s=>`
        <div class="session-row">
          <span>${s.es_extra?'<strong>EXTRA</strong> ':''}Sesión ${s.numero||''} — ${s.fecha} ${s.monto_extra?`($${s.monto_extra})`:''} ${s.notas?'('+s.notas+')':''}</span>
          <button class="small danger" onclick="deleteSession(${s.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addSession(${p.id}, false)">+ Marcar sesión</button>
      <button style="margin-top:0.5rem;" onclick="addSession(${p.id}, true)">+ Agregar extra (sesión + monto)</button>
    </div>

    <div class="form-section">
      <h3>Productos</h3>
      ${p.products.length===0?'<p>Sin productos.</p>':p.products.map(pr=>`
        <div class="session-row">
          <span>${pr.nombre} x${pr.cantidad} — $${(pr.cantidad*pr.precio_unitario).toFixed(0)} (${pr.fecha})</span>
          <button class="small danger" onclick="deletePatientProduct(${pr.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addProductToPatient(${p.id})">+ Agregar producto</button>
    </div>

    <div class="form-section">
      <h3>Pagos / Abonos</h3>
      ${p.payments.length===0?'<p>Sin pagos.</p>':p.payments.map(pay=>`
        <div class="session-row">
          <span>${pay.fecha} — $${pay.monto} ${pay.notas?'('+pay.notas+')':''}</span>
          <button class="small danger" onclick="deletePayment(${pay.id})">Quitar</button>
        </div>
      `).join('')}
      <button style="margin-top:0.8rem;" onclick="addPayment(${p.id})">+ Registrar abono</button>
    </div>

    <div class="form-section">
      <h3>Medidas (Inicio / Final / Perdió)</h3>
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

async function addTreatmentToPatient(patientId) {
  if (treatments.length===0) return alert('Primero crea tratamientos en el módulo Tratamientos');
  const opts = treatments.map((t,i)=>`${i+1}. ${t.nombre} ($${t.precio})`).join('\n');
  const n = prompt('Elige tratamiento:\n'+opts);
  if (!n) return;
  const t = treatments[parseInt(n)-1];
  if (!t) return;
  await fetch(`/api/patients/${patientId}/treatments`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ treatment_id:t.id, nombre:t.nombre, precio:t.precio, sesiones:t.sesiones, ganancia_por_sesion:t.ganancia_por_sesion })
  });
  showDetail(patientId);
}

async function deletePatientTreatment(id) {
  if (!confirm('¿Quitar tratamiento?')) return;
  await fetch(`/api/patient-treatments/${id}`, {method:'DELETE'});
  if (currentPatientId) showDetail(currentPatientId);
}

async function addSession(patientId, isExtra) {
  const fecha = prompt('Fecha:', new Date().toISOString().slice(0,10));
  if (!fecha) return;
  let monto = 0, numero = 0;
  if (isExtra) {
    monto = parseFloat(prompt('Monto extra:')||0);
    if (isNaN(monto)) return;
  } else {
    numero = parseInt(prompt('Número de sesión:')||0);
  }
  await fetch(`/api/patients/${patientId}/sessions`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ fecha, numero, es_extra:isExtra, monto_extra:monto, notas:prompt('Notas:')||'' })
  });
  showDetail(patientId);
}

async function deleteSession(id) {
  if (!confirm('¿Quitar?')) return;
  await fetch(`/api/sessions/${id}`, {method:'DELETE'});
  if (currentPatientId) showDetail(currentPatientId);
}

async function addProductToPatient(patientId) {
  if (products.length===0) return alert('No hay productos en inventario');
  const opts = products.map((p,i)=>`${i+1}. ${p.nombre} (stock: ${p.cantidad} · $${p.precio_venta})`).join('\n');
  const n = prompt('Elige producto:\n'+opts);
  if (!n) return;
  const prod = products[parseInt(n)-1];
  if (!prod) return;
  const cant = parseInt(prompt('Cantidad:', '1')||1);
  if (cant > prod.cantidad) return alert('No hay suficiente stock');
  await fetch(`/api/patients/${patientId}/products`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ product_id:prod.id, cantidad:cant, precio_unitario:prod.precio_venta })
  });
  await loadProducts();
  showDetail(patientId);
}

async function deletePatientProduct(id) {
  if (!confirm('¿Quitar producto? (se devolverá al inventario)')) return;
  await fetch(`/api/patient-products/${id}`, {method:'DELETE'});
  await loadProducts();
  if (currentPatientId) showDetail(currentPatientId);
}

async function addPayment(patientId) {
  const monto = parseFloat(prompt('Monto:'));
  if (!monto) return;
  const fecha = prompt('Fecha:', new Date().toISOString().slice(0,10));
  await fetch(`/api/patients/${patientId}/payments`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ monto, fecha, notas:prompt('Notas:')||'' })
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

// ========== MÓDULOS ==========
function showTreatments() {
  formSection.innerHTML = `
    <div class="toolbar"><h2>Tratamientos</h2><button onclick="hideModule()">← Volver</button></div>
    <button onclick="showTreatmentForm()">+ Nuevo</button>
    <div id="treatments-list" style="margin-top:1rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  renderTreatments();
}

function renderTreatments() {
  document.getElementById('treatments-list').innerHTML = treatments.map(t => `
    <div class="card" style="cursor:default;">
      <div><strong>${t.nombre}</strong><br><small>$${t.precio} · ${t.sesiones} ses · Ganancia $${t.ganancia_por_sesion||0}/ses</small></div>
      <div><button class="small danger" onclick="deleteTreatment(${t.id})">Eliminar</button></div>
    </div>
  `).join('') || '<p>Sin tratamientos</p>';
}

function showTreatmentForm() {
  const nombre = prompt('Nombre del tratamiento:');
  if (!nombre) return;
  const precio = parseFloat(prompt('Precio total:')||0);
  const sesiones = parseInt(prompt('Sesiones:')||10);
  const ganancia = parseFloat(prompt('Ganancia por sesión:')||0);
  fetch('/api/treatments', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ nombre, precio, sesiones, ganancia_por_sesion:ganancia })
  }).then(() => loadTreatments().then(renderTreatments));
}

async function deleteTreatment(id) {
  if (!confirm('¿Eliminar?')) return;
  await fetch(`/api/treatments/${id}`, {method:'DELETE'});
  await loadTreatments();
  renderTreatments();
}

function showProducts() {
  formSection.innerHTML = `
    <div class="toolbar"><h2>Inventario de Productos</h2><button onclick="hideModule()">← Volver</button></div>
    <button onclick="showProductForm()">+ Nuevo producto</button>
    <div id="products-list" style="margin-top:1rem;"></div>
  `;
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
  renderProducts();
}

function renderProducts() {
  document.getElementById('products-list').innerHTML = products.map(p => `
    <div class="card" style="cursor:default;">
      <div><strong>${p.nombre}</strong><br><small>Stock: ${p.cantidad} · Precio venta: $${p.precio_venta}</small></div>
      <div>
        <button class="small" onclick="addIncome(${p.id})">+ Ingreso</button>
        <button class="small danger" onclick="deleteProduct(${p.id})">Eliminar</button>
      </div>
    </div>
  `).join('') || '<p>Sin productos</p>';
}

function showProductForm() {
  const nombre = prompt('Nombre del producto:');
  if (!nombre) return;
  const precio = parseFloat(prompt('Precio de venta:')||0);
  const cantidad = parseInt(prompt('Cantidad inicial:')||0);
  fetch('/api/products', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ nombre, precio_venta:precio, cantidad })
  }).then(() => loadProducts().then(renderProducts));
}

async function addIncome(id) {
  const cant = parseInt(prompt('Cantidad a ingresar:')||0);
  if (!cant) return;
  const fecha = prompt('Fecha:', new Date().toISOString().slice(0,10));
  await fetch(`/api/products/${id}/income`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ cantidad:cant, fecha, notas:prompt('Notas:')||'' })
  });
  await loadProducts();
  renderProducts();
}

async function deleteProduct(id) {
  if (!confirm('¿Eliminar producto?')) return;
  await fetch(`/api/products/${id}`, {method:'DELETE'});
  await loadProducts();
  renderProducts();
}

function showWeeklyReport() {
  const start = prompt('Fecha inicio (AAAA-MM-DD):', new Date(Date.now()-7*86400000).toISOString().slice(0,10));
  const end = prompt('Fecha fin (AAAA-MM-DD):', new Date().toISOString().slice(0,10));
  if (!start || !end) return;
  fetch(`/api/reports/weekly?start=${start}&end=${end}`)
    .then(r => r.json())
    .then(data => {
      formSection.innerHTML = `
        <div class="toolbar"><h2>Resumen semanal (${start} a ${end})</h2><button onclick="hideModule()">← Volver</button></div>
        <table class="medidas-table">
          <thead><tr><th>Tratamiento</th><th>Sesiones</th><th>Ganancia</th></tr></thead>
          <tbody>${data.map(r => `<tr><td>${r.tratamiento}</td><td>${r.cantidad_sesiones}</td><td>$${r.ganancia_total||0}</td></tr>`).join('')}</tbody>
        </table>
        <p><strong>Total ganancia: $${data.reduce((s,r)=>s+(r.ganancia_total||0),0).toFixed(0)}</strong></p>
      `;
      listSection.classList.add('hidden');
      detailSection.classList.add('hidden');
      formSection.classList.remove('hidden');
    });
}

function hideModule() {
  formSection.classList.add('hidden');
  listSection.classList.remove('hidden');
}

// Formulario paciente (simplificado para medidas inicio/final)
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
  const zonas = ['Busto','Cadera','Cintura','Brazo D','Brazo I','Abdomen','Muslo De','Muslo Iz','Pantorrilla De','Pantorrilla Iz'];
  const medidasRows = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g,'_');
    const m = p?.medidas?.[key] || {};
    return `<tr><td>${z}</td><td><input name="med_${key}_inicio" value="${m.inicio||''}"></td><td><input name="med_${key}_final" value="${m.final||''}"></td></tr>`;
  }).join('');

  formSection.innerHTML = `
    <div class="toolbar"><h2>${p?'Editar':'Nueva'} paciente</h2><button class="secondary" onclick="cancelForm()">Cancelar</button></div>
    <form onsubmit="savePatient(event, ${p?p.id:'null'})">
      <div class="form-section">
        <h3>Datos</h3>
        <div class="form-grid">
          <div><label>Nombre *</label><input name="nombre" required value="${p?.nombre||''}"></div>
          <div><label>Apellido</label><input name="apellido" value="${p?.apellido||''}"></div>
          <div><label>Teléfono</label><input name="telefono" value="${p?.telefono||''}"></div>
          <div><label>Cédula</label><input name="cedula" value="${p?.cedula||''}"></div>
          <div><label>Próxima cita</label><input name="proxima_cita" type="date" value="${p?.proxima_cita||''}"></div>
          <div><label>Foto</label><input type="file" accept="image/*" onchange="previewPhoto(event)"><img id="photo-preview" class="photo-preview ${currentPhotoBase64?'':'hidden'}" src="${currentPhotoBase64||''}"></div>
        </div>
      </div>
      <div class="form-section">
        <h3>Medidas (Inicio / Final)</h3>
        <table class="medidas-table"><thead><tr><th>Zona</th><th>Inicio</th><th>Final</th></tr></thead><tbody>${medidasRows}</tbody></table>
      </div>
      <div class="form-section">
        <label>Diagnóstico</label><textarea name="diagnostico">${p?.diagnostico||''}</textarea>
      </div>
      <button type="submit">Guardar</button>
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
  const fd = new FormData(e.target);
  const data = Object.fromEntries(fd);
  const medidas = {};
  ['busto','cadera','cintura','brazo_d','brazo_i','abdomen','muslo_de','muslo_iz','pantorrilla_de','pantorrilla_iz'].forEach(key => {
    medidas[key] = { inicio: fd.get(`med_${key}_inicio`)||'', final: fd.get(`med_${key}_final`)||'' };
  });
  data.medidas = medidas;
  data.foto = currentPhotoBase64 || null;

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/patients/${id}` : '/api/patients';
  const res = await fetch(url, { method, headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) });
  if (res.ok) {
    formSection.classList.add('hidden');
    listSection.classList.remove('hidden');
    loadPatients();
    alert('Guardado');
  }
}

// Botones en toolbar
document.addEventListener('DOMContentLoaded', () => {
  const toolbar = document.querySelector('.toolbar');
  if (toolbar) {
    const div = document.createElement('div');
    div.innerHTML = `
      <button class="secondary" onclick="showTreatments()">Tratamientos</button>
      <button class="secondary" onclick="showProducts()">Inventario</button>
      <button class="secondary" onclick="showWeeklyReport()">Resumen semanal</button>
    `;
    toolbar.appendChild(div);
  }
});

checkAuth();
