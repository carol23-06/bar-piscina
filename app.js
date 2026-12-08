import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut, EmailAuthProvider, reauthenticateWithCredential } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, query, where, writeBatch, setDoc, deleteDoc, increment, getDocsFromServer, disableNetwork, enableNetwork } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { firebaseConfig, USUARIOS } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// El dinero se guarda en céntimos para evitar errores de redondeo.
const ALERGENOS = ["Gluten", "Crustáceos", "Huevo", "Pescado", "Cacahuetes", "Soja", "Lácteos", "Frutos de cáscara", "Apio", "Mostaza", "Sésamo", "Sulfitos", "Altramuces", "Moluscos"];
const S = { insumos: [], productos: [], cuentas: [], pendientes: [], pedidos: [], fiados: [], movimientos: [], mesas: 8 };
let vista = null, perfil = null, cuentaId = null, dia = hoy(), unsubs = [], unsubCaja = null, borrador = {};
// Cada dispositivo entra con su cuenta (correo en USUARIOS) y solo ve y carga lo suyo.
// Los permisos de verdad están en firestore.rules; esto solo ordena la pantalla.
const PERFIL = {
  cocina:  { inicio: "pendientes", vistas: ["pendientes", "mesas", "stock", "avisos", "fiados"], datos: ["insumos", "productos", "cuentas", "pendientes", "pedidos", "fiados", "config"] },
  sala:    { inicio: "mesas", vistas: ["mesas", "productos", "fiados"], datos: ["insumos", "productos", "cuentas", "pendientes", "pedidos", "fiados", "config"] },
  gestion: { inicio: "beneficio", vistas: ["beneficio", "caja", "fiados"], datos: ["insumos", "productos", "fiados", "caja"] },
};
const TITULOS = { mesas: "Mesas", pendientes: "Pendientes", stock: "Stock", avisos: "Avisos", fiados: "Fiados", productos: "Carta y stock", beneficio: "Beneficio", caja: "Caja" };
const desplegados = new Set();
let calc = { id: "", nombre: "", pack: "", uds: "", venta: "" };

const $ = (s) => document.querySelector(s);
const enUso = (id, salvo) => S.productos.some((p) => p.id !== salvo && p.receta?.some((r) => r.insumoId === id));
// Los artículos retirados de la carta no avisan.
const bajos = () => S.insumos.filter((i) => i.stock <= i.minimo && !(i.retirado && !enUso(i.id)));
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (c) => (c / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const num = (v) => Number(String(v).trim().replace(",", "."));
const cent = (v) => Math.round(num(v) * 100);
const mins = (t) => Math.max(0, Math.floor((Date.now() - t) / 60000));
function hoy() { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
const nuevo = (col) => doc(collection(db, col));
const costeProd = (p) => Math.round((p.receta || []).reduce((s, r) => s + r.cant * (S.insumos.find((i) => i.id === r.insumoId)?.coste || 0), 0));

function toast(m) { const t = $("#toast"); t.textContent = m; t.style.display = "block"; clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = "none"), 4000); }
// No se espera a la confirmación del servidor: sin cobertura la escritura queda en cola.
function guardar(promesa) { promesa.catch((e) => { console.error(e); toast("No se ha guardado. Revisa la cuenta e inténtalo otra vez."); }); }

function formulario(titulo, html, onOk) {
  const d = $("#dlg");
  d.innerHTML = `<form><h2>${esc(titulo)}</h2>${html}<p class="row"><button type="button" id="no">Cancelar</button><button class="p">Aceptar</button></p></form>`;
  d.querySelector("#no").onclick = () => d.close();
  d.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    if (onOk(Object.fromEntries(new FormData(e.target)), e.target) !== false) d.close();
  };
  d.showModal();
}
const campo = (n, l, v = "", extra = "") => `<label>${l}<input name="${n}" value="${esc(v)}" ${extra} required></label>`;
const decimal = 'inputmode="decimal" pattern="\\s*[0-9]+([.,][0-9]+)?\\s*"';

/* ---------- Sesión y datos en vivo ---------- */
onAuthStateChanged(auth, (user) => {
  unsubs.forEach((u) => u()); unsubs = [];
  unsubCaja?.(); unsubCaja = null;
  perfil = user ? USUARIOS[user.email.toLowerCase()] : null;
  if (!PERFIL[perfil]) perfil = null;
  cuentaId = null; vista = null; menu(false);
  $("#salir").hidden = !user; $("#menu").hidden = !perfil;
  if (!user) return login();
  if (!perfil) {
    $("#titulo").textContent = "Piscina de Albendea";
    $("#main").innerHTML = `<p class="card">El correo <b>${esc(user.email)}</b> no tiene ningún perfil (cocina, sala o gestión). Añádelo en <code>USUARIOS</code>, en firebase-config.js.</p>`;
    return;
  }
  vista = PERFIL[perfil].inicio;
  $("#nav").innerHTML = PERFIL[perfil].vistas.map((v) => `<button data-v="${v}">${TITULOS[v]}${v === "pendientes" ? ' <b id="npend"></b>' : v === "avisos" ? ' <b id="navisos"></b>' : ""}</button>`).join("");
  const escuchar = (ref, fn) => unsubs.push(onSnapshot(ref, fn, () => toast("Sin permiso: revisa las reglas y tu correo.")));
  const col = (k, ref) => escuchar(ref, (s) => { S[k] = s.docs.map((d) => ({ id: d.id, ...d.data() })); pintar(); });
  const fuentes = {
    insumos: () => col("insumos", collection(db, "insumos")),
    productos: () => col("productos", collection(db, "productos")),
    cuentas: () => col("cuentas", query(collection(db, "cuentas"), where("estado", "==", "abierta"))),
    pendientes: () => col("pendientes", query(collection(db, "pedidos"), where("estado", "==", "pendiente"))),
    pedidos: () => col("pedidos", query(collection(db, "pedidos"), where("abierta", "==", true))),
    fiados: () => col("fiados", collection(db, "fiados")),
    config: () => escuchar(doc(db, "config", "general"), (s) => { S.mesas = s.data()?.mesas ?? 8; pintar(); }),
    caja: () => verDia(hoy()),
  };
  PERFIL[perfil].datos.forEach((k) => fuentes[k]());
  pintar();
});
function verDia(f) {
  dia = f; unsubCaja?.(); S.movimientos = [];
  unsubCaja = onSnapshot(query(collection(db, "movimientos"), where("fecha", "==", f)), (s) => { S.movimientos = s.docs.map((d) => d.data()); pintar(); }, () => toast("No se puede leer la caja."));
}
function login() {
  $("#dlg").close();
  $("#main").innerHTML = `<form class="card" id="f"><h2>Entrar</h2>${campo("email", "Correo", "", 'type="email"')}${campo("clave", "Contraseña", "", 'type="password"')}<button class="p">Entrar</button></form>`;
  $("#f").onsubmit = (e) => { e.preventDefault(); const f = e.target; signInWithEmailAndPassword(auth, f.email.value, f.clave.value).catch(() => toast("No se ha podido entrar. Revisa correo, contraseña y conexión.")); };
}

/* ---------- Vistas ---------- */
function pintar() {
  if (!auth.currentUser || !perfil || !vista) return;
  // No repintar mientras se escribe en la calculadora (cerraría el teclado).
  if (document.activeElement?.matches("#calc input")) return;
  const avisos = bajos().length;
  if ($("#npend")) $("#npend").textContent = S.pendientes.length || "";
  if ($("#navisos")) $("#navisos").textContent = avisos || "";
  $("#punto").hidden = !(perfil === "cocina" && (S.pendientes.length || avisos));
  $("#titulo").textContent = vista === "mesas" ? "Piscina de Albendea" : TITULOS[vista];
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.v === vista));
  const c = S.cuentas.find((x) => x.id === cuentaId);
  const vistas = { mesas: vMesas, pendientes: vPendientes, stock: vStock, fiados: vFiados, productos: vProductos, avisos: vAvisos, beneficio: vBeneficio, caja: vCaja };
  $("#main").innerHTML = c ? vCuenta(c) : vistas[vista]();
}
function tarjetaCuenta(c) {
  const esperando = S.pendientes.filter((p) => p.cuentaId === c.id);
  const m = esperando.length ? mins(Math.min(...esperando.map((p) => p.creado))) : null;
  const clase = m === null ? "ocupada" : m >= 10 ? "tarde" : "espera";
  return `<button class="${clase}" data-a="abrir" data-id="${c.id}"><b>${esc(c.nombre)}</b><br>${eur(c.total)}<small>${m === null ? "Nada pendiente" : `Espera ${m} min`}</small></button>`;
}
function vMesas() {
  let h = '<div class="grid">';
  for (let n = 1; n <= S.mesas; n++) {
    const cs = S.cuentas.filter((c) => c.mesa === n);
    h += cs.length ? cs.map(tarjetaCuenta).join("") : `<button data-a="ocupar" data-n="${n}"><b>Mesa ${n}</b><small>Libre</small></button>`;
  }
  const otras = S.cuentas.filter((c) => !c.mesa || c.mesa > S.mesas);
  return h + `</div><h2>Otras cuentas</h2><div class="grid">${otras.map(tarjetaCuenta).join("")}<button data-a="barra">+ Cuenta en barra</button></div>${perfil === "cocina" ? "" : '<p><button data-a="mesas">Cambiar número de mesas</button></p>'}`;
}
const textoLineas = (p) => p.lineas.map((l) => `${l.cant} × ${esc(l.nombre)}`).join(", ");
function vPendientes() {
  const ps = [...S.pendientes].sort((a, b) => a.creado - b.creado);
  return "<h2>Por servir (el más antiguo primero)</h2>" + (ps.map((p) => {
    const n = p.lineas.reduce((t, l) => t + l.cant, 0);
    return `<div class="card"><details data-id="${p.id}" ${desplegados.has(p.id) ? "open" : ""}><summary><b>${esc(p.etiqueta)}</b> · <span class="${mins(p.creado) >= 10 ? "bad" : ""}">${mins(p.creado)} min</span> · ${n} ${n === 1 ? "producto" : "productos"}</summary><ul>${p.lineas.map((l) => `<li>${l.cant} × ${esc(l.nombre)}</li>`).join("")}</ul></details><button class="p" data-a="servir" data-id="${p.id}">Servido</button></div>`;
  }).join("") || "<p>No hay nada pendiente.</p>");
}
function vCuenta(c) {
  const ps = S.pedidos.filter((p) => p.cuentaId === c.id).sort((a, b) => a.creado - b.creado);
  const cats = [...new Set(S.productos.map((p) => p.categoria))].sort();
  return `<div class="row"><button data-a="volver">← Volver</button><b>${esc(c.nombre)} · ${eur(c.total)}</b><button class="p" data-a="${ps.length ? "cobrar" : "liberar"}">${ps.length ? "Cobrar" : "Liberar"}</button></div>
  ${ps.map((p) => `<div class="card row"><span>${textoLineas(p)}<small>${p.estado === "pendiente" ? `Pendiente · ${mins(p.creado)} min` : "Servido"}</small></span><button class="d" data-a="anular" data-id="${p.id}">Anular</button></div>`).join("")}
  <h2>Nuevo pedido</h2>${cats.map((k) => `<h2>${esc(k)}</h2>` + S.productos.filter((p) => p.categoria === k).map((p) => `<div class="card row"><span>${esc(p.nombre)}<small>${eur(p.precio)}</small></span><button data-a="menos">−</button><output data-p="${p.id}">${borrador[p.id] || 0}</output><button data-a="mas">+</button></div>`).join("")).join("") || "<p>Primero dad de alta productos.</p>"}
  <button class="p" data-a="enviar">Apuntar pedido</button>`;
}
function vFiados() {
  const fs = S.fiados.filter((f) => f.saldo > 0).sort((a, b) => b.saldo - a.saldo);
  return `<h2>Pendiente de cobro: ${eur(fs.reduce((s, f) => s + f.saldo, 0))}</h2>` + fs.map((f) => `<div class="card row"><span>${esc(f.nombre)}<small>Debe ${eur(f.saldo)}</small></span>${perfil === "cocina" ? "" : `<button data-a="pagar" data-id="${esc(f.id)}">Cobrar</button>`}</div>`).join("") || "<p>No hay fiados pendientes.</p>";
}
function vProductos() {
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre);
  const carta = [...S.productos].sort(porNombre).map((p) => `<div class="card row"><span>${esc(p.nombre)}</span><b>${eur(p.precio)}</b><button data-a="producto" data-id="${p.id}">Editar</button></div>`).join("");
  const almacen = [...S.insumos].sort(porNombre).map((i) => `<div class="card row"><span>${esc(i.nombre)}<small class="${i.stock <= i.minimo ? "bad" : ""}">${+i.stock.toFixed(2)} ${esc(i.unidad)}${i.stock <= i.minimo ? " · reponer" : ""}</small></span><button data-a="compra" data-id="${i.id}">Compra</button><button data-a="insumo" data-id="${i.id}">Editar</button></div>`).join("");
  return `<div class="row"><h2>Carta</h2><button class="p" data-a="producto">+ Producto</button></div>${carta}<div class="row"><h2>Almacén</h2><button class="p" data-a="insumo">+ Artículo</button></div>${almacen}${botonEjemplos()}`;
}
// Stock y avisos de cocina: solo lectura. Los límites se cambian en Carta y stock > Editar artículo (sala).
const cantidad = (i) => `${+i.stock.toFixed(2)} ${esc(i.unidad)}`;
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre);
function vStock() {
  return "<h2>Stock</h2>" + ([...S.insumos].filter((i) => !(i.retirado && !enUso(i.id))).sort(porNombre).map((i) => `<div class="card row"><span>${esc(i.nombre)}<small class="${i.stock <= i.minimo ? "bad" : ""}">Quedan ${cantidad(i)}${i.stock <= i.minimo ? " · reponer" : ""}</small></span></div>`).join("") || "<p>No hay artículos en el almacén.</p>");
}
function vAvisos() {
  return "<h2>Stock bajo</h2>" + (bajos().sort(porNombre).map((i) => `<div class="card alerta"><b>${esc(i.nombre)}</b><small>Quedan ${cantidad(i)} · aviso en ${i.minimo} ${esc(i.unidad)}</small></div>`).join("") || "<p>No hay avisos.</p>");
}
function listaMargenes() {
  return "<h2>Margen de cada producto</h2>" + [...S.productos].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => {
    const c = costeProd(p), m = p.precio - c;
    return `<div class="card"><span>${esc(p.nombre)}</span><small>Precio ${eur(p.precio)} · coste ${eur(c)}</small><span class="${m > 0 ? "good" : "bad"}">Margen ${eur(m)} (${p.precio ? Math.round((m / p.precio) * 100) : 0} %)</span></div>`;
  }).join("");
}
// Productos que se venden tal cual se compran (gastan 1 unidad de un artículo).
const sencillos = () => S.productos.filter((p) => p.receta?.length === 1 && p.receta[0].cant === 1 && S.insumos.some((i) => i.id === p.receta[0].insumoId));
function resultado() {
  const pack = num(calc.pack), uds = num(calc.uds), venta = num(calc.venta);
  if (!(calc.pack && calc.venta && pack >= 0 && uds > 0 && venta >= 0)) return "<p>Rellena los tres números para ver el beneficio.</p>";
  const coste = pack / uds, gana = venta - coste;
  const fila = (t, v) => `<div class="row"><span>${t}</span><b class="${gana > 0 ? "good" : "bad"}">${v}</b></div>`;
  return `<div class="row"><span>Coste por unidad</span><b>${eur(coste * 100)}</b></div>` + fila("Beneficio por unidad", eur(gana * 100)) + fila(`Beneficio vendiendo las ${esc(calc.uds)}`, eur(gana * uds * 100)) + fila("Margen sobre la venta", `${venta ? Math.round((gana / venta) * 100) : 0} %`);
}
function vBeneficio() {
  return `<h2>Calcular beneficio</h2><form id="calc" class="card">
  <label>Producto<select id="cprod"><option value="">— Nuevo producto —</option>${sencillos().map((p) => `<option value="${p.id}" ${p.id === calc.id ? "selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></label>
  ${campo("nombre", "Nombre", calc.nombre)}
  ${campo("pack", "Precio del distribuidor por todo el paquete (€)", calc.pack, decimal)}
  ${campo("uds", "Unidades que trae el paquete", calc.uds, 'type="number" min="1" step="1"')}
  ${campo("venta", "Precio de venta de una unidad (€)", calc.venta, decimal)}
  <div id="res">${resultado()}</div>
  <p><button class="p">${calc.id ? "Guardar cambios" : "Guardar como producto nuevo"}</button></p>
  <small>${calc.id ? "Actualiza nombre, coste y precio. El stock no cambia." : "Se añade a la carta, con las unidades del paquete como stock inicial."}</small></form>${listaMargenes()}`;
}
function elegirCalc(id) {
  const p = S.productos.find((x) => x.id === id);
  const i = p && S.insumos.find((x) => x.id === p.receta[0].insumoId);
  const uds = i?.packUds || 1;
  calc = p ? { id, nombre: p.nombre, pack: String(+((i.coste * uds) / 100).toFixed(2)), uds: String(uds), venta: (p.precio / 100).toFixed(2) } : { id: "", nombre: "", pack: "", uds: "", venta: "" };
  document.activeElement?.blur();
  pintar();
}
function guardarCalc() {
  const uds = num(calc.uds), coste = (num(calc.pack) / uds) * 100, nombre = calc.nombre.trim();
  if (!(nombre && uds > 0 && coste >= 0 && cent(calc.venta) >= 0)) return toast("Revisa los datos");
  const p = S.productos.find((x) => x.id === calc.id);
  const b = writeBatch(db);
  if (p) {
    const i = S.insumos.find((x) => x.id === p.receta[0].insumoId);
    b.update(doc(db, "insumos", i.id), { coste, packUds: uds, ...(i.nombre === p.nombre && { nombre }) });
    b.update(doc(db, "productos", p.id), { nombre, precio: cent(calc.venta) });
  } else {
    const art = nuevo("insumos"), prod = nuevo("productos");
    b.set(art, { nombre, unidad: "ud", coste, packUds: uds, stock: uds, minimo: 0 });
    b.set(prod, { nombre, categoria: "Otros", precio: cent(calc.venta), receta: [{ insumoId: art.id, cant: 1 }] });
    calc.id = prod.id;
  }
  document.activeElement?.blur();
  guardar(b.commit()); pintar(); toast("Guardado");
}

/* ---------- Productos de ejemplo ---------- */
// [id, nombre, categoría, precio (cént.), artículo, unidad, coste (cént.), stock, gasto por venta, uds. por paquete]
const EJEMPLOS = [
  ["ej-refresco", "Refresco lata", "Bebidas", 180, "Refresco lata", "ud", 50, 24, 1, 24],
  ["ej-agua", "Agua 50 cl", "Bebidas", 100, "Agua 50 cl", "ud", 20, 24, 1, 24],
  ["ej-helado", "Helado", "Helados", 200, "Helado", "ud", 70, 20, 1, 20],
  ["ej-cana", "Caña", "Bebidas", 180, "Barril de cerveza", "ml", 0.3, 30000, 200, 30000],
];
const hayEjemplos = () => S.productos.some((p) => p.id.startsWith("ej-")) || S.insumos.some((i) => i.id.startsWith("ej-"));
const botonEjemplos = () => `<p><button data-a="ejemplos">${hayEjemplos() ? "Borrar productos de ejemplo" : "Cargar productos de ejemplo"}</button></p>`;
function ejemplos() {
  const borrar = hayEjemplos();
  if (borrar && !confirm("¿Borrar los productos de ejemplo y su stock?")) return;
  const b = writeBatch(db);
  EJEMPLOS.forEach(([id, nombre, categoria, precio, articulo, unidad, coste, stock, gasto, packUds]) => {
    if (borrar) { b.delete(doc(db, "productos", id)); b.delete(doc(db, "insumos", id)); return; }
    b.set(doc(db, "insumos", id), { nombre: articulo, unidad, coste, stock, minimo: gasto * 5, packUds });
    b.set(doc(db, "productos", id), { nombre, categoria, precio, receta: [{ insumoId: id, cant: gasto }] });
  });
  guardar(b.commit());
}

function vCaja() {
  const ventas = S.movimientos.filter((m) => m.tipo === "venta"), cobros = S.movimientos.filter((m) => m.tipo === "cobroFiado");
  const suma = (l, k = "total") => l.reduce((s, m) => s + m[k], 0);
  const por = (met) => suma(S.movimientos.filter((m) => m.metodo === met));
  const fila = (t, v) => `<div class="row"><span>${t}</span><b>${eur(v)}</b></div>`;
  return `<label>Día<input type="date" id="dia" value="${dia}"></label>
  <div class="card">${fila("Vendido", suma(ventas))}${fila("Coste de lo vendido", suma(ventas, "coste"))}${fila("Margen bruto", suma(ventas) - suma(ventas, "coste"))}</div>
  <div class="card">${fila("Efectivo", por("efectivo"))}${fila("Tarjeta", por("tarjeta"))}${fila("Bizum", por("bizum"))}${fila("Dejado a deber", por("fiado"))}<small>Incluye ${eur(suma(cobros))} de fiados cobrados.</small></div>
  <p><button class="d" data-a="reset">Poner los datos a cero</button></p>`;
}

/* ---------- Acciones ---------- */
function abrirCuenta(nombre, mesa) {
  const ref = nuevo("cuentas");
  cuentaId = ref.id; borrador = {};
  guardar(setDoc(ref, { nombre, mesa, estado: "abierta", total: 0, creada: Date.now() }));
  pintar();
}
function enviarPedido(c) {
  const lineas = Object.entries(borrador).filter(([, n]) => n > 0).map(([id, cant]) => {
    const p = S.productos.find((x) => x.id === id);
    return p && { productoId: id, nombre: p.nombre, cant, precio: p.precio, coste: costeProd(p), consumo: (p.receta || []).map((r) => ({ insumoId: r.insumoId, cant: r.cant * cant })) };
  }).filter(Boolean);
  if (!lineas.length) return toast("Añade algún producto");
  const b = writeBatch(db);
  b.set(nuevo("pedidos"), { cuentaId: c.id, etiqueta: c.nombre, lineas, estado: "pendiente", abierta: true, creado: Date.now() });
  b.update(doc(db, "cuentas", c.id), { total: increment(lineas.reduce((s, l) => s + l.precio * l.cant, 0)) });
  moverStock(b, lineas, -1);
  borrador = {}; guardar(b.commit()); pintar(); toast("Pedido apuntado");
}
function moverStock(b, lineas, signo) {
  const total = {};
  lineas.forEach((l) => l.consumo.forEach((x) => (total[x.insumoId] = (total[x.insumoId] || 0) + x.cant)));
  Object.entries(total).forEach(([id, n]) => { if (S.insumos.some((i) => i.id === id)) b.update(doc(db, "insumos", id), { stock: increment(signo * n) }); });
}
function anular(p) {
  if (!confirm("¿Anular este pedido? El stock se devuelve.")) return;
  const b = writeBatch(db);
  b.delete(doc(db, "pedidos", p.id));
  b.update(doc(db, "cuentas", p.cuentaId), { total: increment(-p.lineas.reduce((s, l) => s + l.precio * l.cant, 0)) });
  moverStock(b, p.lineas, 1);
  guardar(b.commit());
}
function cobrar(c) {
  formulario(`Cobrar ${eur(c.total)}`, `<label>Forma de pago<select name="metodo"><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="bizum">Bizum</option><option value="fiado">Fiado (queda a deber)</option></select></label><label>Nombre (solo si es fiado)<input name="cliente" list="nombres"></label><datalist id="nombres">${S.fiados.map((f) => `<option value="${esc(f.nombre)}">`).join("")}</datalist>`, ({ metodo, cliente }) => {
    const nombre = cliente.trim();
    if (metodo === "fiado" && !nombre) { toast("Escribe el nombre de quien debe"); return false; }
    // Se relee la cuenta por si ha cambiado con el diálogo abierto.
    const actual = S.cuentas.find((x) => x.id === c.id);
    if (!actual || actual.total !== c.total) { toast("La cuenta ha cambiado. Revísala."); return; }
    const ps = S.pedidos.filter((p) => p.cuentaId === c.id);
    const b = writeBatch(db);
    // El id del cobro es el de la cuenta: las reglas impiden cobrarla dos veces.
    b.set(doc(db, "movimientos", c.id), { tipo: "venta", fecha: hoy(), creado: Date.now(), total: c.total, metodo, cliente: nombre, cuenta: c.nombre, coste: ps.reduce((s, p) => s + p.lineas.reduce((t, l) => t + l.coste * l.cant, 0), 0), lineas: ps.flatMap((p) => p.lineas.map((l) => ({ nombre: l.nombre, cant: l.cant, precio: l.precio }))) });
    b.update(doc(db, "cuentas", c.id), { estado: "cerrada" });
    ps.forEach((p) => b.update(doc(db, "pedidos", p.id), { abierta: false }));
    if (metodo === "fiado") b.set(doc(db, "fiados", nombre.toLowerCase().replace(/[\/.\s]+/g, "-")), { nombre, saldo: increment(c.total) }, { merge: true });
    cuentaId = null; guardar(b.commit()); pintar();
  });
}
function pagarFiado(f) {
  formulario(`Cobrar a ${f.nombre}`, campo("importe", "Importe (€)", (f.saldo / 100).toFixed(2), decimal) + `<label>Forma de pago<select name="metodo"><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="bizum">Bizum</option></select></label>`, ({ importe, metodo }) => {
    const v = cent(importe);
    if (!(v > 0 && v <= f.saldo)) { toast("Importe no válido"); return false; }
    const b = writeBatch(db);
    b.update(doc(db, "fiados", f.id), { saldo: increment(-v) });
    b.set(nuevo("movimientos"), { tipo: "cobroFiado", fecha: hoy(), creado: Date.now(), total: v, metodo, cliente: f.nombre, coste: 0 });
    guardar(b.commit());
  });
}
function editarInsumo(i) {
  formulario(i ? "Editar artículo" : "Nuevo artículo", campo("nombre", "Nombre (ej. Barril, Lata cola, Pan)", i?.nombre) + campo("unidad", "Unidad (ud, ml, g)", i?.unidad || "ud") + (i ? "" : campo("stock", "Cantidad actual", "0", decimal)) + campo("coste", "Coste por unidad (€). En ml o g puede ser 0,004", i ? +(i.coste / 100).toFixed(5) : "", decimal) + campo("minimo", "Avisar cuando queden", i?.minimo ?? "0", decimal) + (i && !enUso(i.id) ? '<button type="button" id="quitar" class="d">Borrar artículo</button>' : ""), (v) => {
    const datos = { nombre: v.nombre.trim(), unidad: v.unidad.trim(), coste: num(v.coste) * 100, minimo: num(v.minimo) };
    if (!i) datos.stock = num(v.stock);
    guardar(setDoc(i ? doc(db, "insumos", i.id) : nuevo("insumos"), datos, { merge: true }));
  });
  const quitar = $("#quitar");
  if (quitar) quitar.onclick = () => { if (confirm(`¿Borrar ${i.nombre} del almacén?`)) { guardar(deleteDoc(doc(db, "insumos", i.id))); $("#dlg").close(); } };
}
function compra(i) {
  formulario(`Compra: ${i.nombre}`, campo("cant", `Cantidad comprada (${esc(i.unidad)})`, "", decimal) + campo("pagado", "Total pagado (€)", "", decimal), (v) => {
    const cant = num(v.cant), pagado = num(v.pagado) * 100;
    if (!(cant > 0)) { toast("Cantidad no válida"); return false; }
    const antes = Math.max(0, i.stock);
    // Coste medio ponderado entre lo que quedaba y lo nuevo.
    guardar(setDoc(doc(db, "insumos", i.id), { stock: increment(cant), coste: (antes * i.coste + pagado) / (antes + cant) }, { merge: true }));
  });
}
function editarProducto(p) {
  if (!S.insumos.length) return toast("Primero añade un artículo en Almacén");
  const filaReceta = (r = {}) => `<div class="row receta"><span><select><option value="">— artículo —</option>${S.insumos.map((i) => `<option value="${i.id}" ${i.id === r.insumoId ? "selected" : ""}>${esc(i.nombre)} (${esc(i.unidad)})</option>`).join("")}</select></span><input placeholder="Cantidad" value="${r.cant ?? ""}" ${decimal} style="width:110px"></div>`;
  formulario(p ? "Editar producto" : "Nuevo producto", campo("nombre", "Nombre", p?.nombre) + campo("categoria", "Categoría (Bebidas, Comida…)", p?.categoria) + campo("precio", "Precio de venta (€)", p ? (p.precio / 100).toFixed(2) : "", decimal) + `<label>Qué gasta del almacén cada unidad vendida</label><div id="receta">${(p?.receta?.length ? p.receta : [{}]).map(filaReceta).join("")}</div><button type="button" id="ing">+ Ingrediente</button> ` + (p ? '<button type="button" id="borrar" class="d">Borrar producto</button>' : "") + `<details><summary>Alérgenos (se ven en la carta de clientes)</summary>${ALERGENOS.map((a) => `<label class="check"><input type="checkbox" value="${a}" ${p?.alergenos?.includes(a) ? "checked" : ""}> ${a}</label>`).join("")}</details>`, (v, form) => {
    const receta = [...form.querySelectorAll(".receta")].map((f) => ({ insumoId: f.querySelector("select").value, cant: num(f.querySelector("input").value) })).filter((r) => r.insumoId && r.cant > 0);
    guardar(setDoc(p ? doc(db, "productos", p.id) : nuevo("productos"), { nombre: v.nombre.trim(), categoria: v.categoria.trim(), precio: cent(v.precio), receta, alergenos: [...form.querySelectorAll(".check input:checked")].map((x) => x.value) }));
  });
  $("#ing").onclick = () => $("#receta").insertAdjacentHTML("beforeend", filaReceta());
  if (p) $("#borrar").onclick = () => borrarProducto(p);
}

// Al borrar un producto se retiran los artículos que ya no usa ningún otro.
function borrarProducto(p) {
  if (!confirm(`¿Borrar ${p.nombre} de la carta?`)) return;
  const b = writeBatch(db);
  b.delete(doc(db, "productos", p.id));
  S.insumos.filter((i) => p.receta?.some((r) => r.insumoId === i.id) && !enUso(i.id, p.id)).forEach((i) => {
    const ref = doc(db, "insumos", i.id);
    if (i.stock <= 0 || confirm(`Quedan ${+i.stock.toFixed(2)} ${i.unidad} de ${i.nombre} en el almacén.\n\nAceptar: borrarlo también.\nCancelar: conservarlo sin avisos.`)) b.delete(ref);
    else b.update(ref, { retirado: true });
  });
  $("#dlg").close(); guardar(b.commit());
}

/* ---------- Puesta a cero ---------- */
// Comprueba la contraseña del usuario conectado (necesita internet).
async function comprobarClave(clave) {
  const u = auth.currentUser;
  try {
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, clave));
    await u.getIdToken(true);
    return true;
  } catch (e) {
    toast(e.code === "auth/network-request-failed" ? "Sin conexión: no se puede comprobar" : "Contraseña incorrecta");
    return false;
  }
}
const campoClave = campo("clave", "Tu contraseña", "", 'type="password" autocomplete="current-password"');
function ir(destino) {
  vista = destino; cuentaId = null;
  if (destino === "caja") verDia(hoy());
  document.activeElement?.blur();
  pintar();
}
function ponerACero() {
  formulario("Poner a cero", `<p class="bad">No se puede deshacer. Cerrad la app en el otro dispositivo.</p><label>Qué quieres borrar<select name="que" required><option value="">— elige —</option><option value="ventas">Ventas, cuentas, pedidos y fiados</option><option value="todo">Todo, incluidos productos y stock</option></select></label>${campoClave}`, ({ que, clave }, form) => {
    const boton = form.querySelector("button.p");
    boton.disabled = true;
    comprobarClave(clave).then(async (ok) => {
      if (!ok) return (boton.disabled = false);
      try {
        // Reconecta para que la base de datos use la sesión recién comprobada.
        await disableNetwork(db);
        await enableNetwork(db);
        const cols = ["movimientos", "pedidos", "cuentas", "fiados", ...(que === "todo" ? ["productos", "insumos"] : [])];
        const refs = (await Promise.all(cols.map((c) => getDocsFromServer(collection(db, c))))).flatMap((s) => s.docs.map((d) => d.ref));
        for (let i = 0; i < refs.length; i += 400) {
          const b = writeBatch(db);
          refs.slice(i, i + 400).forEach((r) => b.delete(r));
          await b.commit();
        }
        borrador = {}; desplegados.clear(); $("#dlg").close(); toast("Datos a cero");
      } catch (e) {
        console.error(e); boton.disabled = false;
        toast(e.code === "permission-denied" ? "Firebase no permite borrar: publica las reglas nuevas." : `No se ha podido borrar (${e.code || e.message})`);
      }
    });
    return false;
  });
}
$("#main").addEventListener("toggle", (e) => { const d = e.target; if (d.dataset.id) d.open ? desplegados.add(d.dataset.id) : desplegados.delete(d.dataset.id); }, true);

/* ---------- Eventos ---------- */
function menu(abrir) {
  $("#nav").hidden = $("#fondo").hidden = !abrir;
  $("#menu").setAttribute("aria-expanded", abrir);
}
$("#menu").onclick = () => menu($("#nav").hidden);
$("#fondo").onclick = () => menu(false);
addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
$("#salir").onclick = () => signOut(auth);
$("#nav").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  menu(false);
  ir(b.dataset.v);
};
$("#main").oninput = (e) => {
  if (!e.target.closest("#calc") || !e.target.name) return;
  calc[e.target.name] = e.target.value;
  $("#res").innerHTML = resultado();
};
$("#main").addEventListener("submit", (e) => { if (e.target.id === "calc") { e.preventDefault(); guardarCalc(); } });
$("#main").onchange = (e) => { if (e.target.id === "cprod") elegirCalc(e.target.value); if (e.target.id === "dia" && e.target.value) verDia(e.target.value); };
$("#main").onclick = (e) => {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  const { a, id, n } = b.dataset;
  const c = S.cuentas.find((x) => x.id === cuentaId);
  const por = (l) => l.find((x) => x.id === id);
  const acciones = {
    abrir: () => { cuentaId = id; borrador = {}; pintar(); },
    ocupar: () => abrirCuenta(`Mesa ${n}`, Number(n)),
    barra: () => formulario("Cuenta en barra", campo("nombre", "Nombre"), (v) => abrirCuenta(v.nombre.trim(), null)),
    mesas: () => formulario("Mesas", campo("n", "Número de mesas", S.mesas, 'type="number" min="1" max="60"'), (v) => guardar(setDoc(doc(db, "config", "general"), { mesas: Number(v.n) }))),
    volver: () => { cuentaId = null; pintar(); },
    mas: () => sumar(b, 1), menos: () => sumar(b, -1),
    enviar: () => enviarPedido(c),
    cobrar: () => cobrar(c),
    liberar: () => { cuentaId = null; guardar(setDoc(doc(db, "cuentas", c.id), { estado: "cerrada" }, { merge: true })); pintar(); },
    servir: () => guardar(setDoc(doc(db, "pedidos", id), { estado: "servido" }, { merge: true })),
    anular: () => anular(por(S.pedidos)),
    pagar: () => pagarFiado(por(S.fiados)),
    insumo: () => editarInsumo(por(S.insumos)),
    compra: () => compra(por(S.insumos)),
    producto: () => editarProducto(por(S.productos)),
    ejemplos,
    reset: ponerACero,
  };
  acciones[a]?.();
};
function sumar(boton, d) {
  const o = boton.parentElement.querySelector("output");
  o.textContent = borrador[o.dataset.p] = Math.max(0, (borrador[o.dataset.p] || 0) + d);
}

const red = () => ($("#net").textContent = navigator.onLine ? "" : "Sin conexión");
addEventListener("online", red); addEventListener("offline", red); red();
setInterval(() => { if (!$("#dlg").open && vista !== "caja") pintar(); }, 30000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
