import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut, EmailAuthProvider, reauthenticateWithCredential } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, query, where, writeBatch, setDoc, deleteDoc, increment, getDocsFromServer, disableNetwork, enableNetwork } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { firebaseConfig, USUARIOS } from "./firebase-config.js";
import { INSUMOS_INICIALES, PRODUCTOS_INICIALES, BEBIDAS_INSUMOS_INICIALES, BEBIDAS_PRODUCTOS_INICIALES, PRODUCTOS_RETIRADOS, INSUMOS_RETIRADOS, RENOMBRADOS } from "./datos-iniciales.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// El dinero se guarda en céntimos para evitar errores de redondeo.
const ALERGENOS = ["Gluten", "Crustáceos", "Huevo", "Pescado", "Cacahuetes", "Soja", "Lácteos", "Frutos de cáscara", "Apio", "Mostaza", "Sésamo", "Sulfitos", "Altramuces", "Moluscos"];
const S = { insumos: [], productos: [], cuentas: [], pendientes: [], pedidos: [], fiados: [], movimientos: [], compras: [], reservas: [], mesas: 8, listo: {} };
let pendVistos = null, audio = null;
let vista = null, perfil = null, cuentaId = null, dia = hoy(), unsubs = [], unsubCaja = null, borrador = {};
// Cada dispositivo entra con su cuenta (correo en USUARIOS) y solo ve y carga lo suyo.
// Los permisos de verdad están en firestore.rules; esto solo ordena la pantalla.
const PERFIL = {
  cocina:  { inicio: "pendientes", vistas: ["pendientes", "mesas", "stock", "fiados"], datos: ["insumos", "productos", "cuentas", "pendientes", "pedidos", "fiados", "config", "compras"] },
  sala:    { inicio: "mesas", vistas: ["mesas", "productos", "fiados"], datos: ["insumos", "productos", "cuentas", "pendientes", "pedidos", "fiados", "config", "compras", "reservas"] },
  gestion: { inicio: "bebidas", vistas: ["bebidas", "comidas", "tapas", "almacen", "compras", "caja", "reservas", "fiados"], datos: ["insumos", "productos", "fiados", "caja", "compras", "reservas"] },
};
const TITULOS = { mesas: "Mesas", pendientes: "Pendientes", stock: "Stock y avisos", fiados: "Fiados", productos: "Carta", bebidas: "Bebidas", comidas: "Comidas", tapas: "Tapas", almacen: "Almacén", compras: "Compras", caja: "Caja", reservas: "Reservas" };
const desplegados = new Set();
// Comidas y bebidas: en Gestión solo se cambia el precio de venta y las cantidades que lleva cada unidad. Aquí se guardan los cambios sin guardar de cada tarjeta.
const ed = {};

const $ = (s) => document.querySelector(s);
const enUso = (id, salvo) => S.productos.some((p) => p.id !== salvo && p.receta?.some((r) => r.insumoId === id));
// Compras: "pendiente" (alguien la ha marcado) o "enproceso" (gestión ya la ha hecho y falta recibirla).
const compraDe = (id) => S.compras.find((c) => c.id === id);
const enProceso = (id) => compraDe(id)?.estado === "enproceso";
// Los artículos retirados de la carta no avisan, ni los que ya tienen la compra en proceso.
const bajos = () => S.insumos.filter((i) => i.stock <= i.minimo && !(i.retirado && !enUso(i.id)) && !enProceso(i.id));
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (c) => (c / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const num = (v) => Number(String(v).trim().replace(",", "."));
const cent = (v) => Math.round(num(v) * 100);
const mins = (t) => Math.max(0, Math.floor((Date.now() - t) / 60000));
function hoy() { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
const nuevo = (col) => doc(collection(db, col));
// Tipos de producto: bebida, comida y tapa. Cada tipo tiene sus propias categorías (subcategorías para el cliente).
// Las de siempre van primero y en este orden; las que invente la gente, después; "Otros", al final.
const TIPOS = { bebida: "Bebidas", comida: "Comidas", tapa: "Tapas" };
const CATS = {
  bebida: ["Cervezas y vinos", "Refrescos", "Zumos", "Bebidas alcohólicas", "Cafés y leche", "Otros"],
  comida: ["Raciones", "Bocadillos y sándwiches", "Hamburguesas", "Tostas", "Helados y postres", "Otros"],
  tapa: ["Tapas frías", "Tapas calientes", "Otros"],
};
// Los productos antiguos no tienen tipo: se deduce de su categoría (igual que en carta.html).
const tipoDe = (p) => {
  if (TIPOS[p.tipo]) return p.tipo;
  const c = (p.categoria || "").toLowerCase();
  if (/tapa/.test(c)) return "tapa";
  if (/bebida|cerveza|vino|refresco|zumo|caf[eé]|agua|copa|licor/.test(c)) return "bebida";
  if (/bocadillo|bocata|s[aá]ndwich|sandwich|raci[oó]n|hamburgues|helado|postre|comida|tosta|plato/.test(c)) return "comida";
  return (p.receta?.length || 0) > 1 ? "comida" : "bebida";
};
const catDe = (p) => (p.categoria || "").trim() || "Otros";
const rangoCat = (c, t) => (c === "Otros" ? 999 : (CATS[t] || []).includes(c) ? CATS[t].indexOf(c) : 100);
const ordenCats = (l, t) => [...new Set(l)].sort((a, b) => rangoCat(a, t) - rangoCat(b, t) || a.localeCompare(b));
const categoriasTodas = (t) => ordenCats([...CATS[t], ...S.productos.filter((p) => tipoDe(p) === t).map(catDe)], t);
// Si ya existe una categoría igual (sin mirar mayúsculas), se reutiliza: evita "bebidas" y "Bebidas" por separado.
const normCat = (txt, t) => { const x = String(txt || "").trim().replace(/\s+/g, " "); return categoriasTodas(t).find((c) => c.toLowerCase() === x.toLowerCase()) || (x && x[0].toUpperCase() + x.slice(1)); };
const selectorCategoria = (actual, nueva = "", t = "bebida") => `<label>Categoría<select name="categoria">${categoriasTodas(t).map((c) => `<option ${c.toLowerCase() === actual.toLowerCase() ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label><label>¿No está? Escribe una categoría nueva<input name="categoriaNueva" value="${esc(nueva)}" placeholder="(opcional)"></label>`;
// Lista de un solo tipo agrupada por categorías, con un título por categoría y botones para saltar a cada una (gestión).
const porCategorias = (lista, fila, t) => ordenCats(lista.map(catDe), t).map((k, i) => `<h2 id="cat-${i}">${esc(k)}</h2>` + lista.filter((p) => catDe(p) === k).sort((a, b) => a.nombre.localeCompare(b.nombre)).map(fila).join("")).join("");
const chipsCat = (lista, t) => { const k = ordenCats(lista.map(catDe), t); return k.length > 1 ? `<div class="chips">${k.map((c, i) => `<button data-a="ircat" data-n="${i}">${esc(c)}</button>`).join("")}</div>` : ""; };
// Carta completa: primero Bebidas, Comidas y Tapas, y dentro de cada una sus categorías (mesas, cocina y sala).
const agrupar = (lista, fila) => {
  const tipos = Object.keys(TIPOS).filter((t) => lista.some((p) => tipoDe(p) === t));
  const chips = tipos.length > 1 ? `<div class="chips">${tipos.map((t) => `<button data-a="irtipo" data-n="${t}">${TIPOS[t]}</button>`).join("")}</div>` : "";
  return chips + tipos.map((t) => {
    const l = lista.filter((p) => tipoDe(p) === t), cats = ordenCats(l.map(catDe), t);
    // Dentro de cada carta (Bebidas, Comidas, Tapas): botones para ir directos a cada subcategoría.
    const sub = cats.length > 1 ? `<div class="chips subchips">${cats.map((k, i) => `<button data-a="irid" data-n="sub-${t}-${i}">${esc(k)}</button>`).join("")}</div>` : "";
    return `<h2 id="tipo-${t}" class="tipo">${TIPOS[t]}</h2>${sub}` + cats.map((k, i) => `<h3 id="sub-${t}-${i}">${esc(k)}</h3>` + l.filter((p) => catDe(p) === k).sort(porNombre).map(fila).join("")).join("");
  }).join("");
};
// Coste de un producto. "sin" = ingredientes que el cliente no quiere (no se gastan ni cuestan).
const costeProd = (p, sin = []) => Math.round((p.receta || []).filter((r) => !sin.includes(r.insumoId)).reduce((s, r) => s + r.cant * (S.insumos.find((i) => i.id === r.insumoId)?.coste || 0), 0));

/* ---------- Alérgenos automáticos ---------- */
// Cada artículo del almacén lleva sus alérgenos; los de un producto son los de sus ingredientes (los que lleva de verdad).
// Si un artículo no los tiene puestos, se deducen de su nombre.
const PISTAS = [
  [/cerveza|ca[ñn]a|botell[ií]n|tercio|barril|clara|radler|shandy/, ["Gluten", "Sulfitos"]],
  [/vino|tinto|rosado|cava|champ|sangr[ií]a|vermut|rebujito|verano|sidra|esp[aá]rrago|vinagre/, ["Sulfitos"]],
  [/leche|cortado|capuchino|batido|helado|\bnata\b|yogur|flan|natillas|cuajada|queso|mantequilla|cola ?cao|nesquik|bomb[oó]n/, ["Lácteos"]],
  [/cacahuete|man[ií]\b/, ["Cacahuetes"]],
  [/almendra|nuez|nueces|avellana|pistacho|anacardo|frutos secos|turr[oó]n/, ["Frutos de cáscara"]],
  [/huevo|tortilla|mayonesa|alioli|ali-oli|flan|merengue|gula/, ["Huevo"]],
  [/\bpan\b|harina|galleta|bizcocho|croqueta|empanad|rebozad|empaniz|romana|s[aá]ndwich|sandwich|bocadillo|tosta|pasta|pizza|cereal|gula/, ["Gluten"]],
  [/at[uú]n|bacalao|boquer|anchoa|merluza|salm[oó]n|pescado|gula|sardina/, ["Pescado"]],
  [/gamba|langostino|cangrejo|marisco|cigala|bogavante/, ["Crustáceos"]],
  [/calamar|sepia|chopito|pulpo|mejill[oó]n|almeja|berberecho|choco|molusco|caracol/, ["Moluscos"]],
  [/soja/, ["Soja"]], [/apio/, ["Apio"]], [/mostaza/, ["Mostaza"]], [/s[eé]samo/, ["Sésamo"]], [/altramuz/, ["Altramuces"]],
];
const adivinar = (nombre) => { const n = String(nombre || "").toLowerCase(); return ALERGENOS.filter((a) => PISTAS.some(([re, l]) => l.includes(a) && re.test(n))); };
const alergDe = (i) => (Array.isArray(i?.alergenos) ? i.alergenos : adivinar(i?.nombre));
const alergenosProd = (receta, insumos = S.insumos) => {
  const usados = (receta || []).filter((r) => r.cant > 0).map((r) => insumos.find((i) => i.id === r.insumoId)).filter(Boolean).map(alergDe);
  return ALERGENOS.filter((a) => usados.some((l) => l.includes(a)));
};
const mismos = (a = [], b = []) => a.length === b.length && a.every((x, k) => x === b[k]);

/* ---------- Almacén: bebida / comida y categoría ---------- */
// Un artículo es de bebida o de comida (las tapas cuentan como comida). Se ve en cada categoría cuyo producto lo usa:
// así, todo lo que lleva una hamburguesa sale junto en Hamburguesas aunque la lechuga también esté en Bocadillos.
const productosDe = (i) => S.productos.filter((p) => p.receta?.some((r) => r.insumoId === i.id));
const tipoIns = (i) => (i.tipo === "bebida" || i.tipo === "comida" ? i.tipo : (() => { const p = productosDe(i)[0]; return p && tipoDe(p) !== "bebida" ? "comida" : "bebida"; })());
const gruposIns = (i) => {
  const t = tipoIns(i), g = [...new Set(productosDe(i).filter((p) => (tipoDe(p) === "bebida") === (t === "bebida")).map(catDe))];
  return g.length ? g : [(i.grupo || "").trim() || "Otros"];
};
const ORD_INS = { bebida: CATS.bebida, comida: [...CATS.comida.filter((c) => c !== "Otros"), ...CATS.tapa.filter((c) => c !== "Otros"), "Otros"] };
const ordenGrupos = (l, t) => [...new Set(l)].sort((a, b) => { const r = (c) => (c === "Otros" ? 999 : ORD_INS[t].includes(c) ? ORD_INS[t].indexOf(c) : 100 + ORD_INS[t].length); return r(a) - r(b) || a.localeCompare(b); });
// Lista de artículos: Bebidas y Comidas, y dentro de cada una sus categorías, con botones para saltar a cada parte.
const agruparInsumos = (lista, fila, { pre = "t", todos = true, chips = true } = {}) => {
  const tipos = ["bebida", "comida"].filter((t) => lista.some((i) => tipoIns(i) === t));
  const arriba = chips && tipos.length > 1 ? `<div class="chips">${tipos.map((t) => `<button data-a="irid" data-n="${pre}-${t}">${TIPOS[t]}</button>`).join("")}</div>` : "";
  return arriba + tipos.map((t) => {
    const por = {};
    lista.filter((i) => tipoIns(i) === t).forEach((i) => (todos ? gruposIns(i) : gruposIns(i).slice(0, 1)).forEach((g) => (por[g] ||= []).push(i)));
    const gs = ordenGrupos(Object.keys(por), t);
    const sub = chips && gs.length > 1 ? `<div class="chips subchips">${gs.map((g, k) => `<button data-a="irid" data-n="${pre}-${t}-${k}">${esc(g)}</button>`).join("")}</div>` : "";
    return `<h2 id="${pre}-${t}" class="tipo">${TIPOS[t]}</h2>${sub}` + gs.map((g, k) => `<h3 id="${pre}-${t}-${k}">${esc(g)}</h3>` + por[g].sort(porNombre).map(fila).join("")).join("");
  }).join("");
};
// Paquete que se compra de cada artículo: unidades y precio (en céntimos). Los antiguos lo deducen de su coste.
const packDe = (i) => { const uds = i.packUds > 0 ? i.packUds : 1; return { uds, precio: typeof i.packPrecio === "number" ? i.packPrecio : Math.round((i.coste || 0) * uds) }; };
const sumaUds = (n, u) => `${+Number(n).toFixed(2)} ${u}`;
// Desplegable con los ingredientes de un producto (solo se muestra si lleva más de uno, o siempre con cantidades en gestión).
const detalleIng = (p, conCant) => {
  if (tipoDe(p) === "bebida") return ""; // las bebidas no enseñan ingredientes
  const l = (p.receta || []).filter((r) => r.cant > 0).map((r) => ({ r, i: S.insumos.find((x) => x.id === r.insumoId) })).filter((x) => x.i);
  if (!l.length || (!conCant && l.length < 2)) return "";
  return `<details data-id="ing-${p.id}" ${desplegados.has("ing-" + p.id) ? "open" : ""}><summary>Ingredientes</summary><ul>${l.map(({ r, i }) => `<li>${esc(i.nombre)}${conCant ? ` · ${+r.cant.toFixed(2)} ${esc(i.unidad)}` : ""}</li>`).join("")}</ul></details>`;
};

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
  unsubs.forEach((u) => u()); unsubs = []; pendVistos = null; S.listo = {}; S.servidor = {}; cartaCargada = false;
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
  $("#nav").innerHTML = PERFIL[perfil].vistas.map((v) => `<button data-v="${v}">${TITULOS[v]}${v === "pendientes" ? ' <b id="npend"></b>' : v === "stock" ? ' <b id="navisos"></b>' : v === "compras" ? ' <b id="ncompras"></b>' : ""}</button>`).join("");
  const escuchar = (ref, fn) => unsubs.push(onSnapshot(ref, fn, () => toast("Sin permiso: revisa las reglas y tu correo.")));
  const col = (k, ref) => escuchar(ref, (s) => { S[k] = s.docs.map((d) => ({ id: d.id, ...d.data(), ...(k === "pendientes" ? { _local: d.metadata.hasPendingWrites } : {}) })); S.listo[k] = true; if (!s.metadata.fromCache) (S.servidor ||= {})[k] = true; if (k === "pendientes") avisarNuevos(); if (k === "insumos" || k === "productos") { cartaAutomatica(); sincronizarCarta(); } pintar(); });
  const fuentes = {
    insumos: () => col("insumos", collection(db, "insumos")),
    productos: () => col("productos", collection(db, "productos")),
    cuentas: () => col("cuentas", query(collection(db, "cuentas"), where("estado", "==", "abierta"))),
    pendientes: () => col("pendientes", query(collection(db, "pedidos"), where("estado", "==", "pendiente"))),
    pedidos: () => col("pedidos", query(collection(db, "pedidos"), where("abierta", "==", true))),
    fiados: () => col("fiados", collection(db, "fiados")),
    compras: () => col("compras", collection(db, "compras")),
    reservas: () => col("reservas", collection(db, "reservas")),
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
  if (document.activeElement?.matches(".edprod input")) return;
  const avisos = bajos().length;
  if ($("#npend")) $("#npend").textContent = S.pendientes.length || "";
  if ($("#navisos")) $("#navisos").textContent = avisos || "";
  if ($("#ncompras")) $("#ncompras").textContent = S.compras.length || "";
  $("#punto").hidden = !((perfil === "cocina" && (S.pendientes.length || avisos)) || (perfil === "gestion" && S.compras.length));
  $("#titulo").textContent = vista === "mesas" ? "Piscina de Albendea" : TITULOS[vista];
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.v === vista));
  const c = S.cuentas.find((x) => x.id === cuentaId);
  const vistas = { mesas: vMesas, pendientes: vPendientes, stock: vStock, fiados: vFiados, productos: vProductos, bebidas: vBebidas, comidas: () => vCarta("comida"), tapas: () => vCarta("tapa"), almacen: vAlmacen, compras: vCompras, caja: vCaja, reservas: vReservas };
  $("#main").innerHTML = c ? vCuenta(c) : vistas[vista]();
}
function tarjetaCuenta(c) {
  const esperando = S.pendientes.filter((p) => p.cuentaId === c.id);
  const m = esperando.length ? mins(Math.min(...esperando.map((p) => p.creado))) : null;
  const clase = m === null ? "ocupada" : m >= 10 ? "tarde" : "espera";
  return `<button class="${clase}" data-a="abrir" data-id="${c.id}"><b>${esc(c.nombre)}</b><br>${eur(c.total)}<small>${m === null ? "Nada pendiente" : `Espera ${m} min`}</small></button>`;
}
// Avisos por ingrediente (no por producto): si falta la carne, avisa de la carne y no de las hamburguesas.
function avisosInsumos() {
  const usos = S.insumos.filter((i) => !enProceso(i.id)).map((i) => {
    const cants = S.productos.flatMap((p) => (p.receta || []).filter((r) => r.insumoId === i.id && r.cant > 0).map((r) => r.cant));
    return cants.length ? { i, m: Math.min(...cants) } : null;
  }).filter(Boolean);
  const agot = usos.filter(({ i, m }) => i.stock + EPS < m).map((x) => x.i).sort(porNombre);
  const poco = usos.filter(({ i, m }) => !(i.stock + EPS < m) && i.stock <= i.minimo).map((x) => x.i).sort(porNombre);
  return (agot.length ? `<div class="card alerta"><b>Ya no queda: ${agot.map((i) => esc(i.nombre)).join(", ")}.</b><small>Lo que lo lleve no se puede pedir.</small></div>` : "")
    + (poco.length ? `<div class="card aviso"><b>Queda poco: ${poco.map((i) => esc(i.nombre)).join(", ")}.</b><small>Ya toca comprar.</small></div>` : "");
}
// La carta de clientes es pública y no puede leer el almacén: aquí se deja en cada producto si está agotado y sus alérgenos.
// Nombres de los ingredientes que lleva de verdad un producto (los ve el cliente al desplegar una comida en la carta).
const nombresIng = (receta, insumos = S.insumos) => (receta || []).filter((r) => r.cant > 0).map((r) => insumos.find((i) => i.id === r.insumoId)?.nombre).filter(Boolean);
let sincH = null;
function sincronizarCarta() {
  clearTimeout(sincH);
  sincH = setTimeout(() => {
    if (!auth.currentUser || !S.listo.insumos || !S.listo.productos) return;
    const b = writeBatch(db); let n = 0;
    S.productos.forEach((p) => {
      const cambios = {}, agotado = disponibles(p) === 0, alergenos = alergenosProd(p.receta), ingredientes = nombresIng(p.receta);
      if (!!p.agotado !== agotado) cambios.agotado = agotado;
      if (!mismos(p.ingredientes, ingredientes)) cambios.ingredientes = ingredientes;
      if (!mismos(p.alergenos, alergenos)) cambios.alergenos = alergenos;
      if (Object.keys(cambios).length) { b.update(doc(db, "productos", p.id), cambios); n++; }
    });
    if (n) b.commit().catch((e) => console.warn("No se ha podido actualizar la carta de clientes", e));
  }, 2500);
}
/* ---------- Reservas (sala y gestión) ---------- */
const fechaBonita = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
function vReservas() {
  const orden = (a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora);
  const hoyF = hoy(), prox = S.reservas.filter((r) => r.fecha >= hoyF).sort(orden), pasadas = S.reservas.filter((r) => r.fecha < hoyF).sort((a, b) => orden(b, a));
  const tarjeta = (r) => `<div class="card row"><span><b>${esc(r.hora)}</b> · ${esc(r.nombre)}<small>${esc(fechaBonita(r.fecha))} · ${r.personas} ${r.personas === 1 ? "persona" : "personas"}</small></span><button data-a="editarreserva" data-id="${esc(r.id)}">Editar</button><button class="d" data-a="borrarreserva" data-id="${esc(r.id)}">Eliminar</button></div>`;
  return `<p><button class="p" data-a="nuevareserva">+ Nueva reserva</button></p><h2>Próximas reservas</h2>${prox.map(tarjeta).join("") || "<p>No hay reservas.</p>"}${pasadas.length ? `<details data-id="reservas-pasadas" ${desplegados.has("reservas-pasadas") ? "open" : ""}><summary>Reservas pasadas (${pasadas.length})</summary>${pasadas.map(tarjeta).join("")}</details>` : ""}`;
}
// Cuando llegan: se les asigna una mesa libre, se abre su cuenta y la reserva desaparece de la lista (también en Gestión).
function llegadaReserva(r) {
  if (!r) return;
  const libres = [];
  for (let n = 1; n <= S.mesas; n++) if (!S.cuentas.some((c) => c.mesa === n)) libres.push(n);
  if (!libres.length) return toast("No hay mesas libres");
  formulario(`${r.nombre} · ${r.personas} ${r.personas === 1 ? "persona" : "personas"}`, `<label>Asignar mesa<select name="mesa" required>${libres.map((n) => `<option value="${n}">Mesa ${n}</option>`).join("")}</select></label>`, (v) => {
    const n = Number(v.mesa);
    if (S.cuentas.some((c) => c.mesa === n)) { toast(`La mesa ${n} ya está ocupada`); return false; }
    const ref = nuevo("cuentas"), b = writeBatch(db);
    b.set(ref, { nombre: `Mesa ${n} · ${r.nombre}`, mesa: n, estado: "abierta", total: 0, creada: Date.now() });
    b.delete(doc(db, "reservas", r.id));
    guardar(b.commit()); toast(`${r.nombre}: mesa ${n}`);
  });
}
function formReserva(r) {
  formulario(r ? "Editar reserva" : "Nueva reserva",
    campo("nombre", "Nombre", r?.nombre || "", 'maxlength="60"') + campo("personas", "Número de clientes", r?.personas || "", 'type="number" min="1" max="200" inputmode="numeric"')
    + campo("fecha", "Día", r?.fecha || hoy(), 'type="date"') + campo("hora", "Hora de llegada", r?.hora || "", 'type="time"'), (v) => {
    const personas = Number(v.personas), nombre = v.nombre.trim();
    if (!nombre || !(Number.isInteger(personas) && personas >= 1) || !v.fecha || !v.hora) { toast("Revisa los datos"); return false; }
    const d = { nombre, personas, fecha: v.fecha, hora: v.hora };
    guardar(r ? setDoc(doc(db, "reservas", r.id), d, { merge: true }) : setDoc(nuevo("reservas"), { ...d, creada: Date.now() }));
    toast("Reserva guardada");
  });
}
function vMesas() {
  // Cocina solo ve las mesas con cuenta abierta, para marcar lo servido y apuntar tapas (sin cobrar ni abrir mesas).
  if (perfil === "cocina") return avisosInsumos() + `<h2>Mesas con cuenta</h2><div class="grid">${S.cuentas.map(tarjetaCuenta).join("") || "<p>No hay mesas con cuenta abierta.</p>"}</div>`;
  const rh = S.reservas.filter((r) => r.fecha === hoy()).sort((a, b) => a.hora.localeCompare(b.hora));
  const reservasHoy = rh.length ? `<div class="card aviso"><h2>Hoy hay ${rh.length === 1 ? "1 reserva" : rh.length + " reservas"}</h2>${rh.map((r) => `<div class="row"><span><b>${esc(r.hora)}</b> · ${esc(r.nombre)}<small>${r.personas} ${r.personas === 1 ? "persona" : "personas"}</small></span><button class="p" data-a="llego" data-id="${esc(r.id)}">Ha llegado</button></div>`).join("")}</div>` : "";
  let h = avisosInsumos() + reservasHoy + '<div class="grid">';
  for (let n = 1; n <= S.mesas; n++) {
    const cs = S.cuentas.filter((c) => c.mesa === n);
    h += cs.length ? cs.map(tarjetaCuenta).join("") : `<button data-a="ocupar" data-n="${n}"><b>Mesa ${n}</b><small>Libre</small></button>`;
  }
  const otras = S.cuentas.filter((c) => !c.mesa || c.mesa > S.mesas);
  return h + `</div><h2>Otras cuentas</h2><div class="grid">${otras.map(tarjetaCuenta).join("")}<button data-a="barra">+ Cuenta en barra</button></div>${perfil === "cocina" ? "" : '<p><button data-a="mesas">Cambiar número de mesas</button></p>'}`;
}
const sinTexto = (l) => (l.sin?.length ? ` (sin ${l.sin.map(esc).join(", ")})` : "");
const textoLineas = (p) => p.lineas.map((l) => `${l.cant} × ${esc(l.nombre)}${sinTexto(l)}`).join(", ");
// Sonido de aviso (solo cocina): el mismo timbre suena dos veces y para solo. El navegador no deja sonar hasta que alguien toca la pantalla una vez.
const sonidoListo = () => audio?.state === "running";
function desbloquear() {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  if (audio.state === "suspended") audio.resume().catch(() => {});
}
["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, desbloquear, { passive: true }));
function sonar() {
  desbloquear();
  if (!audio) return;
  const tocar = () => [0, 0.9].forEach((t) => [880, 1320].forEach((f, k) => {
    const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + t + k * 0.18;
    o.frequency.value = f; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
    o.start(t0); o.stop(t0 + 0.4);
  }));
  Promise.resolve(audio.resume()).then(tocar).catch(() => {});
  navigator.vibrate?.(200);
}
// Suena cuando llega a cocina un pedido que no estaba antes (la primera carga no cuenta).
function avisarNuevos() {
  const ids = new Set(S.pendientes.map((p) => p.id));
  // Los pedidos que apunta la propia cocina (aún sin confirmar por el servidor) no suenan.
  if (perfil === "cocina" && pendVistos && S.pendientes.some((p) => !pendVistos.has(p.id) && !p._local)) sonar();
  pendVistos = ids;
}
function vPendientes() {
  const ps = [...S.pendientes].sort((a, b) => a.creado - b.creado);
  const activar = perfil !== "cocina" ? "" : sonidoListo() ? "" : '<button class="p" data-a="sonido">🔔 Toca aquí para activar el sonido de los pedidos</button>';
  return (sonidoListo() ? "" : activar) + avisosInsumos() + "<h2>Por servir (el más antiguo primero)</h2>" + (ps.map((p) => {
    const n = p.lineas.reduce((t, l) => t + l.cant, 0);
    return `<div class="card"><details data-id="${p.id}" ${desplegados.has(p.id) ? "open" : ""}><summary><b>${esc(p.etiqueta)}</b> · <span class="${mins(p.creado) >= 10 ? "bad" : ""}">${mins(p.creado)} min</span> · ${n} ${n === 1 ? "producto" : "productos"}</summary><ul>${p.lineas.map((l) => `<li>${l.cant} × ${esc(l.nombre)}${l.sin?.length ? ` <b class="bad">SIN ${l.sin.map(esc).join(", ")}</b>` : ""}</li>`).join("")}</ul></details><button class="p" data-a="servir" data-id="${p.id}">Servido</button></div>`;
  }).join("") || "<p>No hay nada pendiente.</p>") + (sonidoListo() ? activar : "");
}
// Unidades que se pueden pedir aún de un producto según el almacén (menos lo ya elegido en el borrador).
// Infinity = el producto no gasta ningún artículo del almacén, así que no tiene límite.
const EPS = 1e-9;
// Las tapas solo las ve y las pide cocina; en sala (caja) no aparecen. No llevan precio de venta.
const visibleEnMesas = (p) => perfil === "cocina" || tipoDe(p) !== "tapa";
// Clave del borrador: "idProducto" o "idProducto#ingrediente1,ingrediente2" cuando se le quitan ingredientes.
const pidDe = (k) => k.split("#")[0];
const sinDe = (k) => (k.includes("#") ? k.split("#")[1].split(",") : []);
const puedeQuitar = (p) => tipoDe(p) !== "bebida" && insumosDe(p).length > 1;
function usoBorrador() {
  const t = {};
  Object.entries(borrador).forEach(([k, n]) => {
    const p = S.productos.find((x) => x.id === pidDe(k)), sin = sinDe(k);
    if (p && n > 0) (p.receta || []).filter((r) => !sin.includes(r.insumoId)).forEach((r) => (t[r.insumoId] = (t[r.insumoId] || 0) + r.cant * n));
  });
  return t;
}
function disponibles(p, uso = {}) {
  let m = Infinity;
  (p.receta || []).forEach((r) => {
    const i = S.insumos.find((x) => x.id === r.insumoId);
    if (!i || !(r.cant > 0)) return;
    m = Math.min(m, Math.floor((i.stock - (uso[r.insumoId] || 0)) / r.cant + EPS));
  });
  return Math.max(0, m);
}
// Ingredientes que no alcanzan para hacer ni una unidad.
const faltantes = (p) => (p.receta || []).map((r) => ({ r, i: S.insumos.find((x) => x.id === r.insumoId) })).filter(({ r, i }) => i && r.cant > 0 && i.stock + EPS < r.cant).map((x) => x.i.nombre);
function vCuenta(c) {
  const ps = S.pedidos.filter((p) => p.cuentaId === c.id).sort((a, b) => a.creado - b.creado);
  const coc = perfil === "cocina";
  const boton = coc ? "" : ps.length ? '<button class="p" data-a="cobrar">Cobrar</button>' : '<button class="p" data-a="liberar">Liberar</button>';
  const lista = ps.map((p) => `<div class="card row"><span>${textoLineas(p)}<small>${p.estado === "pendiente" ? `Pendiente · ${mins(p.creado)} min` : "Servido"}</small></span>${coc ? (p.estado === "pendiente" ? `<button class="p" data-a="servir" data-id="${p.id}">Servido</button>` : "") : `<button class="d" data-a="anular" data-id="${p.id}">Anular</button>`}</div>`).join("");
  const uso = usoBorrador();
  const aviso = avisosInsumos();
  // En mesas y cocina los productos se piden tal cual: no se puede cambiar nada de ellos (los ingredientes solo se consultan).
  const fila = (p) => {
    const comp = (p.receta || []).filter((r) => r.cant > 0).length > 1;
    const libres = disponibles(p, uso), agot = disponibles(p) === 0;
    const estado = agot ? `<b class="bad">Falta ${faltantes(p).map(esc).join(", ") || "stock"}</b>` : comp ? (libres === 0 ? '<b class="bad">No quedan más</b>' : "") : libres === Infinity ? "" : libres === 0 ? '<b class="bad">No quedan más</b>' : `Quedan ${libres}`;
    const info = `${tipoDe(p) === "tapa" ? "Sin cargo" : eur(p.precio)}${estado ? " · " + estado : ""}`;
    const n = borrador[p.id] || 0;
    const quitar = puedeQuitar(p) ? `<button data-a="sin" data-id="${esc(p.id)}" ${libres < 1 ? "disabled" : ""}>Sin…</button>` : "";
    const variantes = Object.entries(borrador).filter(([k]) => k.startsWith(p.id + "#")).map(([k, v]) => `<div class="card row"><span>${esc(p.nombre)} <b class="bad">SIN ${sinDe(k).map((id) => esc(S.insumos.find((i) => i.id === id)?.nombre || id)).join(", ")}</b></span><button data-a="menos" data-k="${esc(k)}">−</button><output>${v}</output><button data-a="mas" data-k="${esc(k)}" ${libres < 1 ? "disabled" : ""}>+</button></div>`).join("");
    return `<div class="card row ${agot ? "agotado" : ""}"><span>${esc(p.nombre)}<small>${info}</small>${detalleIng(p)}</span>${quitar}<button data-a="menos" data-k="${p.id}" ${n ? "" : "disabled"}>−</button><output>${n}</output><button data-a="mas" data-k="${p.id}" ${libres < 1 ? "disabled" : ""}>+</button></div>${variantes}`;
  };
  const pedido = `<h2>${coc ? "Apuntar tapas" : "Nuevo pedido"}</h2>${agrupar(S.productos.filter((p) => visibleEnMesas(p) && (!coc || tipoDe(p) === "tapa")), fila) || (coc ? "<p>No hay tapas en la carta.</p>" : "<p>Primero dad de alta productos.</p>")}<button class="p" data-a="enviar">${coc ? "Apuntar tapas" : "Apuntar pedido"}</button>`;
  return `${aviso}<div class="row"><button data-a="volver">← Volver</button><b>${esc(c.nombre)}${coc ? "" : " · " + eur(c.total)}</b>${boton}</div>${lista}${pedido}`;
}
function vFiados() {
  const fs = S.fiados.filter((f) => f.saldo > 0).sort((a, b) => b.saldo - a.saldo);
  return `<h2>Pendiente de cobro: ${eur(fs.reduce((s, f) => s + f.saldo, 0))}</h2>` + fs.map((f) => `<div class="card row"><span>${esc(f.nombre)}<small>Debe ${eur(f.saldo)}</small></span>${perfil === "cocina" ? "" : `<button data-a="pagar" data-id="${esc(f.id)}">Cobrar</button>`}</div>`).join("") || "<p>No hay fiados pendientes.</p>";
}
const insumosDe = (p) => (p.receta || []).map((r) => S.insumos.find((i) => i.id === r.insumoId)).filter(Boolean);
const botonComprarProducto = (p) => {
  const is = insumosDe(p);
  if (!is.length) return "";
  return is.every((i) => S.compras.some((c) => c.id === i.id)) ? '<button disabled>En compras ✓</button>' : `<button data-a="comprarprod" data-id="${p.id}">Comprar</button>`;
};
// Comprar desde la carta: apunta en Compras los artículos que gasta el producto (si son varios, se elige cuáles).
function comprarProducto(p) {
  const pend = insumosDe(p).filter((i) => !S.compras.some((c) => c.id === i.id));
  if (!pend.length) return;
  if (pend.length === 1) return pedirCompra(pend[0]);
  formulario(`Comprar para ${p.nombre}`, pend.map((i) => `<label class="check"><input type="checkbox" name="i-${esc(i.id)}" checked> ${esc(i.nombre)}<small>Quedan ${cantidad(i)}</small></label>`).join(""), (v) => {
    const elegidos = pend.filter((i) => `i-${i.id}` in v);
    if (!elegidos.length) { toast("Elige algún artículo"); return false; }
    elegidos.forEach((i) => guardar(setDoc(doc(db, "compras", i.id), { nombre: i.nombre, unidad: i.unidad, creado: Date.now() })));
    toast(`Apuntado en Compras: ${elegidos.map((i) => i.nombre).join(", ")}`);
  });
}
// Sala solo consulta la carta: productos con sus ingredientes en un desplegable. El almacén y los alérgenos se editan en Gestión.
function vProductos() {
  return "<h2>Carta</h2>" + (agrupar(S.productos.filter(visibleEnMesas), (p) => `<div class="card row ${disponibles(p) === 0 ? "agotado" : ""}"><span>${esc(p.nombre)}${disponibles(p) === 0 ? ' <b class="bad">Agotado</b>' : ""}${p.alergenos?.length ? `<small>Alérgenos: ${esc(p.alergenos.join(", "))}</small>` : ""}${detalleIng(p)}</span><b>${eur(p.precio)}</b>${botonComprarProducto(p)}</div>`) || "<p>Todavía no hay productos.</p>");
}
// Almacén (solo gestión): bebidas y comidas, cada una por categorías. Cada artículo es un paquete que se compra: unidades y precio.
function vAlmacen() {
  const fila = (i) => {
    const pk = packDe(i), c = compraDe(i.id), proceso = c?.estado === "enproceso", bajo = i.stock <= i.minimo && !proceso;
    const accion = proceso ? `<button class="p" data-a="recibida" data-id="${esc(i.id)}">Compra recibida</button>` : `<button data-a="realizar" data-id="${esc(i.id)}">Realizar compra</button>`;
    const al = alergDe(i);
    return `<div class="card row"><span>${esc(i.nombre)}<small class="${bajo ? "bad" : ""}">Quedan ${cantidad(i)}${bajo ? " · reponer" : ""}</small><small>Paquete: ${sumaUds(pk.uds, esc(i.unidad))} por ${eur(pk.precio)} · coste ${(pk.precio / pk.uds / 100).toLocaleString("es-ES", { maximumFractionDigits: 4 })} € por ${esc(i.unidad)} · aviso en ${i.minimo}</small>${proceso ? `<small class="warn">Compra en proceso: ${c.packs > 1 ? c.packs + " paquetes · " : ""}llegan ${sumaUds(c.uds ?? pk.uds, esc(i.unidad))}</small>` : ""}${al.length ? `<small>Alérgenos: ${esc(al.join(", "))}</small>` : ""}</span>${accion}<button data-a="insumo" data-id="${esc(i.id)}">Editar</button><button class="d" data-a="borrarinsumo" data-id="${esc(i.id)}">Eliminar</button></div>`;
  };
  return `<h2>Almacén</h2>${agruparInsumos(S.insumos, fila, { pre: "alm" }) || "<p>No hay artículos en el almacén.</p>"}`;
}
// Stock y avisos de cocina, en una sola pantalla y solo lectura, por bebidas y comidas y sus categorías. Los límites se cambian en Gestión > Almacén > Editar.
const cantidad = (i) => `${+i.stock.toFixed(2)} ${esc(i.unidad)}`;
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre);
const botonComprar = (i) => { const c = compraDe(i.id); return c ? `<button disabled>${c.estado === "enproceso" ? "Compra en proceso ✓" : "En compras ✓"}</button>` : `<button data-a="comprar" data-id="${i.id}">Comprar</button>`; };
function vStock() {
  const aviso = (i) => `<div class="card alerta row"><span><b>${esc(i.nombre)}</b><small>Quedan ${cantidad(i)} · aviso en ${i.minimo} ${esc(i.unidad)}</small></span>${botonComprar(i)}</div>`;
  const fila = (i) => `<div class="card row"><span>${esc(i.nombre)}<small class="${i.stock <= i.minimo && !enProceso(i.id) ? "bad" : ""}">Quedan ${cantidad(i)}${i.stock <= i.minimo && !enProceso(i.id) ? " · reponer" : ""}${enProceso(i.id) ? " · compra en proceso" : ""}</small></span>${botonComprar(i)}</div>`;
  const avisos = agruparInsumos(bajos(), aviso, { pre: "av", todos: false, chips: false }) || "<p>No hay avisos.</p>";
  const proceso = S.compras.filter((c) => c.estado === "enproceso").sort(porNombre);
  const enCamino = proceso.length ? `<h2>Compras en proceso</h2>${proceso.map((c) => `<div class="card row"><span>${esc(c.nombre)}<small class="warn">Pedido: llegan ${sumaUds(c.uds, esc(c.unidad))}</small></span></div>`).join("")}` : "";
  const todo = agruparInsumos(S.insumos.filter((i) => !(i.retirado && !enUso(i.id))), fila, { pre: "st" }) || "<p>No hay artículos en el almacén.</p>";
  return `<h2>Avisos de stock bajo</h2>${avisos}${enCamino}<h2>Todo el stock</h2>${todo}`;
}
// Bebidas (Gestión): como en Comidas, solo se cambia el precio de venta y la cantidad de producto que lleva cada unidad. No se enseñan ingredientes.
// Precio del paquete, unidades que trae y aviso de stock se cambian en Almacén > Editar.
function vBebidas() {
  const lista = S.productos.filter((p) => tipoDe(p) === "bebida");
  return `<h2>Beneficio de cada bebida</h2>` + (chipsCat(lista, "bebida") + porCategorias(lista, (p) => tarjetaProd(p, "bebida"), "bebida") || "<p>Todavía no hay nada.</p>");
}
// Qué bebidas de la carta inicial faltan (por id o por nombre, para no duplicar las que ya metiste a mano).
const normNombre = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
function bebidasFaltantes() {
  const productos = BEBIDAS_PRODUCTOS_INICIALES.filter(([id, nombre]) => !S.productos.some((p) => p.id === id || (tipoDe(p) === "bebida" && normNombre(p.nombre) === normNombre(nombre))));
  const usados = new Set(productos.flatMap(([, , , , , receta]) => receta.map(([i]) => i)));
  const insumos = BEBIDAS_INSUMOS_INICIALES.filter(([id]) => usados.has(id) && !S.insumos.some((i) => i.id === id));
  return { productos, insumos };
}

// La carta por defecto aparece sola al entrar (sala o gestión): añade lo que falte, quita lo retirado y aplica los nombres nuevos.
// Nunca pisa precios ni cantidades que ya hayas cambiado.
let cartaCargada = false;
function cartaAutomatica() {
  if (cartaCargada || !["sala", "gestion"].includes(perfil)) return;
  if (!S.listo.productos || !S.listo.insumos || !S.servidor?.productos || !S.servidor?.insumos) return;
  cartaCargada = true;
  const b = writeBatch(db); let n = 0;
  // 1) Retirados (brandy, orujo, pacharán y tapas que ya no van): fuera, con sus artículos si no los usa otro producto.
  const quitar = S.productos.filter((p) => PRODUCTOS_RETIRADOS.includes(p.id));
  quitar.forEach((p) => b.delete(doc(db, "productos", p.id)));
  const fuera = new Set(quitar.map((p) => p.id));
  S.insumos.filter((i) => INSUMOS_RETIRADOS.includes(i.id) && !S.productos.some((p) => !fuera.has(p.id) && p.receta?.some((r) => r.insumoId === i.id))).forEach((i) => {
    b.delete(doc(db, "insumos", i.id));
    const c = compraDe(i.id);
    if (c) { b.delete(doc(db, "compras", c.id)); if (c.gastoId) b.delete(doc(db, "movimientos", c.gastoId)); }
  });
  n += quitar.length;
  // 2) Nombres nuevos (solo si el producto aún tiene el nombre antiguo).
  RENOMBRADOS.forEach(([id, viejo, nuevo]) => { const p = S.productos.find((x) => x.id === id); if (p && p.nombre === viejo) { b.update(doc(db, "productos", id), { nombre: nuevo }); n++; } });
  // 3) Lo que falte de la carta por defecto.
  const bf = bebidasFaltantes();
  const insumos = [
    ...INSUMOS_INICIALES.filter(([id]) => !S.insumos.some((i) => i.id === id)).map(([id, nombre, unidad, uds, precio, alergenos]) => ({ id, nombre, unidad, packUds: uds, packPrecio: Math.round(precio * 100), alergenos, tipo: "comida" })),
    ...bf.insumos.map(([id, nombre, unidad, uds, precio, alergenos]) => ({ id, nombre, unidad, packUds: uds, packPrecio: Math.round(precio * 100), alergenos, tipo: "bebida" })),
  ];
  insumos.forEach(({ id, ...d }) => b.set(doc(db, "insumos", id), { ...d, coste: d.packPrecio / d.packUds, stock: d.packUds, minimo: d.unidad === "ud" ? Math.ceil(d.packUds * 0.2) : +(d.packUds * 0.2).toFixed(2) }));
  const todos = [...insumos, ...S.insumos];
  [...PRODUCTOS_INICIALES.filter(([id]) => !S.productos.some((p) => p.id === id)), ...bf.productos].forEach(([id, nombre, tipo, categoria, precio, receta]) => {
    const r = receta.map(([insumoId, cant]) => ({ insumoId, cant }));
    b.set(doc(db, "productos", id), { nombre, tipo, categoria, precio: Math.round(precio * 100), receta: r, alergenos: alergenosProd(r, todos), ingredientes: nombresIng(r, todos), agotado: false }); n++;
  });
  if (n || insumos.length) b.commit().catch((e) => { cartaCargada = false; console.warn("No se ha podido cargar la carta por defecto", e); });
}
// Tapas manuales: se crean con nombre y categoría (frías o calientes) y luego se les añaden ingredientes, cantidades y precios.
function nuevaTapa() {
  formulario("Añadir tapa", campo("nombre", "Nombre de la tapa", "", 'maxlength="60"') + selectorCategoria("Tapas calientes", "", "tapa"), (v) => {
    const nombre = v.nombre.trim();
    if (!nombre) { toast("Escribe un nombre"); return false; }
    if (S.productos.some((p) => tipoDe(p) === "tapa" && normNombre(p.nombre) === normNombre(nombre))) { toast("Esa tapa ya existe"); return false; }
    const categoria = normCat(v.categoriaNueva, "tapa") || v.categoria;
    guardar(setDoc(nuevo("productos"), { nombre, tipo: "tapa", categoria, precio: 0, receta: [], alergenos: [], ingredientes: [], agotado: false }));
    toast("Tapa añadida");
  });
}

/* ---------- Comidas y tapas ---------- */
// La carta de comidas y tapas viene hecha (datos-iniciales.js). En Gestión solo se cambia el precio de venta y, en las comidas,
// la cantidad de cada ingrediente por plato. En tapas solo el precio. Mesas y cocina solo piden lo que hay.
const valorVenta = (p) => ed[p.id]?.venta ?? (p.precio / 100).toFixed(2);
const valorCant = (p, r) => ed[p.id]?.c?.[r.insumoId] ?? String(+r.cant.toFixed(3));
const recetaEditada = (p) => (p.receta || []).map((r) => ({ insumoId: r.insumoId, cant: ed[p.id]?.c && r.insumoId in ed[p.id].c ? num(ed[p.id].c[r.insumoId]) : r.cant }));
// Beneficio del producto final (no de cada ingrediente suelto): precio de venta menos lo que cuestan sus ingredientes por plato.
function resultadoProd(p) {
  if (tipoDe(p) === "bebida") return resultadoBebida(p);
  if (tipoDe(p) === "tapa") {
    const receta = recetaEditada(p);
    if (receta.some((r) => !Number.isFinite(r.cant))) return '<small class="bad">Revisa los números</small>';
    const sinCoste = receta.some((r) => r.cant > 0 && !S.insumos.find((i) => i.id === r.insumoId)?.coste) ? '<small class="warn">Algún ingrediente no tiene precio de paquete: cuenta como 0 €.</small>' : "";
    const al = alergenosProd(receta);
    return `<div class="row"><span>Coste por tapa</span><b>${eur(costeProd({ receta }))}</b></div>${sinCoste}<small>Alérgenos (automático): ${al.length ? esc(al.join(", ")) : "ninguno"}</small>`;
  }
  const venta = num(valorVenta(p)), receta = recetaEditada(p);
  if (!Number.isFinite(venta) || receta.some((r) => !Number.isFinite(r.cant))) return '<small class="bad">Revisa los números</small>';
  const coste = costeProd({ receta }) / 100, gana = venta - coste, clase = gana > 0 ? "good" : "bad";
  const sinCoste = receta.some((r) => r.cant > 0 && !S.insumos.find((i) => i.id === r.insumoId)?.coste) ? '<small class="warn">Algún ingrediente no tiene precio de paquete en el Almacén: cuenta como 0 €.</small>' : "";
  const al = alergenosProd(receta);
  return `<div class="row"><span>Coste de los ingredientes</span><b>${eur(coste * 100)}</b></div><div class="row"><span>Beneficio por unidad</span><b class="${clase}">${eur(gana * 100)}</b></div><div class="row"><span>Margen sobre la venta</span><b class="${clase}">${venta ? Math.round((gana / venta) * 100) : 0} %</b></div>${sinCoste}<small>Alérgenos (automático): ${al.length ? esc(al.join(", ")) : "ninguno"}</small>`;
}
// Bebidas: precio, coste, margen y lo que daría un paquete entero (si la bebida gasta un solo artículo).
function resultadoBebida(p) {
  const venta = num(valorVenta(p)), receta = recetaEditada(p);
  if (!Number.isFinite(venta) || receta.some((r) => !Number.isFinite(r.cant))) return '<small class="bad">Revisa los números</small>';
  const precio = Math.round(venta * 100), coste = costeProd({ receta }), m = precio - coste, clase = m > 0 ? "good" : "bad";
  const con = receta.filter((r) => r.cant > 0), i = con.length === 1 ? S.insumos.find((x) => x.id === con[0].insumoId) : null;
  let paquete = "";
  if (i) {
    const pk = packDe(i), n = pk.uds / con[0].cant, entero = Math.round(precio * n);
    const tit = i.unidad === "ud" && con[0].cant === 1 ? `Paquete de ${+pk.uds.toFixed(2)}` : `Paquete de ${sumaUds(pk.uds, esc(i.unidad))} (salen ${+n.toFixed(1)})`;
    paquete = `<small>${tit}: cuesta ${eur(pk.precio)} · vendido entero ${eur(entero)} · beneficio ${eur(entero - pk.precio)}</small>`;
  }
  const sinCoste = con.some((r) => !S.insumos.find((x) => x.id === r.insumoId)?.coste) ? '<small class="warn">Falta el precio del paquete en el Almacén: cuenta como 0 €.</small>' : "";
  return `<small>Precio ${eur(precio)} · coste ${eur(coste)}</small><div class="${clase}">Margen ${eur(m)} (${precio ? Math.round((m / precio) * 100) : 0} %)</div>${paquete}${sinCoste}`;
}
function tarjetaProd(p, tipo) {
  const lin = (p.receta || []).map((r) => ({ r, i: S.insumos.find((x) => x.id === r.insumoId) })).filter((x) => x.i);
  // Tapas: sin precio de venta. Se editan ingredientes, cantidades por tapa y precio del paquete; el coste sale de ahí.
  if (tipo === "tapa") {
    const filas = lin.map(({ r, i }) => `<div class="row ing"><span>${esc(i.nombre)}<small>Paquete: ${+packDe(i).uds.toFixed(2)} ${esc(i.unidad)} · ${eur(packDe(i).precio)}</small></span><input data-ing="${esc(r.insumoId)}" value="${esc(valorCant(p, r))}" ${decimal} aria-label="Cantidad de ${esc(i.nombre)} en ${esc(p.nombre)}"><small class="u">${esc(i.unidad)}</small><button type="button" data-a="insumo" data-id="${esc(i.id)}">Precio</button><button type="button" class="d" data-a="quitaring" data-id="${esc(p.id)}" data-ing="${esc(i.id)}" aria-label="Quitar ${esc(i.nombre)}">✕</button></div>`).join("");
    return `<form class="card edprod" data-id="${esc(p.id)}"><b>${esc(p.nombre)}</b><div class="res">${resultadoProd(p)}</div>${lin.length ? `<details data-id="edi-${esc(p.id)}" open><summary>Ingredientes por tapa (cantidad que lleva)</summary>${filas}</details>` : "<small>Sin ingredientes: el coste es 0 €.</small>"}<p><button type="button" data-a="nuevoing" data-id="${esc(p.id)}">+ Añadir ingrediente</button></p><p class="row"><button class="p">Guardar</button><button type="button" data-a="renombrar" data-id="${esc(p.id)}">Cambiar nombre</button><button type="button" class="d" data-a="borrarprod" data-id="${esc(p.id)}">Eliminar</button></p></form>`;
  }
  if (tipo === "tapa") return `<div class="card"><b>${esc(p.nombre)}</b><small>Coste por tapa: ${eur(costeProd(p))} · sin precio de venta</small><p class="row"><button type="button" data-a="renombrar" data-id="${esc(p.id)}">Cambiar nombre</button><button type="button" class="d" data-a="borrarprod" data-id="${esc(p.id)}">Eliminar</button></p></div>`;
  // Bebidas: sin ingredientes. Cantidad de producto solo si no es "1 unidad" (ml de ron, g de café…).
  if (tipo === "bebida") {
    const campos = lin.filter(({ r, i }) => !(i.unidad === "ud" && r.cant === 1)).map(({ r, i }) => `<div class="row ing"><span>${lin.length > 1 ? esc(i.nombre) : "Cantidad que lleva cada unidad"}</span><input data-ing="${esc(r.insumoId)}" value="${esc(valorCant(p, r))}" ${decimal} aria-label="Cantidad de ${esc(i.nombre)} en ${esc(p.nombre)}"><small class="u">${esc(i.unidad)}</small></div>`).join("");
    return `<form class="card edprod" data-id="${esc(p.id)}"><b>${esc(p.nombre)}</b><div class="res">${resultadoProd(p)}</div>${campos}<label>Precio de venta (€)<input name="venta" value="${esc(valorVenta(p))}" ${decimal} required></label><p class="row"><button class="p">Guardar</button><button type="button" data-a="renombrar" data-id="${esc(p.id)}">Cambiar nombre</button><button type="button" class="d" data-a="borrarprod" data-id="${esc(p.id)}">Eliminar</button></p></form>`;
  }
  const ings = lin.map(({ r, i }) => `<div class="row ing"><span>${esc(i.nombre)}</span><input data-ing="${esc(r.insumoId)}" value="${esc(valorCant(p, r))}" ${decimal} aria-label="Cantidad de ${esc(i.nombre)} en ${esc(p.nombre)}"><small class="u">${esc(i.unidad)}</small></div>`).join("");
  return `<form class="card edprod" data-id="${esc(p.id)}"><b>${esc(p.nombre)}</b>${lin.length ? `<details data-id="edi-${esc(p.id)}" open><summary>Ingredientes por unidad (cantidad que lleva)</summary>${ings}</details>` : '<small class="warn">Sin ingredientes en el almacén.</small>'}<label>Precio de venta (€)<input name="venta" value="${esc(valorVenta(p))}" ${decimal} required></label><div class="res">${resultadoProd(p)}</div><p class="row"><button class="p">Guardar</button><button type="button" data-a="renombrar" data-id="${esc(p.id)}">Cambiar nombre</button><button type="button" class="d" data-a="borrarprod" data-id="${esc(p.id)}">Eliminar</button></p></form>`;
}
function vCarta(tipo) {
  const lista = S.productos.filter((p) => tipoDe(p) === tipo);
  const titulo = tipo === "tapa" ? "Coste de cada tapa" : "Beneficio de cada comida";
  const nueva = tipo === "tapa" ? '<p><button class="p" data-a="nuevatapa">+ Añadir tapa</button></p>' : "";
  return `<h2>${titulo}</h2>${nueva}` + (chipsCat(lista, tipo) + porCategorias(lista, (p) => tarjetaProd(p, tipo), tipo) || "<p>Todavía no hay nada.</p>");
}
// Tapas: añade un ingrediente (uno del almacén o uno nuevo con su paquete y precio) con la cantidad que lleva cada tapa.
function nuevoIngTapa(p) {
  if (!p) return;
  const libres = S.insumos.filter((i) => !(i.retirado && !enUso(i.id)) && !(p.receta || []).some((r) => r.insumoId === i.id)).sort((x, y) => x.nombre.localeCompare(y.nombre));
  const inp = (n, l, extra = "") => `<label>${l}<input name="${n}" ${extra}></label>`;
  formulario(`${p.nombre}: añadir ingrediente`,
    `<label>Usar uno que ya está en el almacén<select name="existente"><option value="">— Ingrediente nuevo —</option>${libres.map((i) => `<option value="${esc(i.id)}">${esc(i.nombre)} (${esc(i.unidad)})</option>`).join("")}</select></label>`
    + inp("nombre", "Nombre del ingrediente nuevo", 'maxlength="60"')
    + `<label>Se gasta en<select name="unidad"><option>g</option><option>ml</option><option>ud</option></select></label>`
    + inp("packUds", "Cantidad que trae el paquete", decimal) + inp("packPrecio", "Precio del paquete (€)", decimal)
    + inp("cant", "Cantidad que lleva cada tapa", decimal), (v) => {
    const cant = num(v.cant);
    if (!(cant > 0)) { toast("Pon la cantidad que lleva cada tapa"); return false; }
    const b = writeBatch(db); let insumos = S.insumos, id = v.existente;
    if (!id) {
      const nombre = v.nombre.trim(), uds = num(v.packUds), precio = Math.round(num(v.packPrecio) * 100);
      if (!(nombre && uds > 0 && precio >= 0 && String(v.packPrecio).trim())) { toast("Pon nombre, cantidad y precio del paquete"); return false; }
      const ref = nuevo("insumos"); id = ref.id;
      const d = { nombre, unidad: v.unidad, packUds: uds, packPrecio: precio, alergenos: adivinar(nombre), tipo: "comida", coste: precio / uds, stock: uds, minimo: +(uds * 0.2).toFixed(2) };
      b.set(ref, d); insumos = [...S.insumos, { id, ...d }];
    }
    const receta = [...(p.receta || []), { insumoId: id, cant }];
    b.update(doc(db, "productos", p.id), { receta, alergenos: alergenosProd(receta, insumos), ingredientes: nombresIng(receta, insumos) });
    guardar(b.commit()); toast("Ingrediente añadido");
  });
}
function quitarIngTapa(p, insumoId) {
  const i = S.insumos.find((x) => x.id === insumoId);
  if (!p || !i) return;
  const solo = !enUso(insumoId, p.id);
  if (!confirm(`¿Quitar "${i.nombre}" de ${p.nombre}?${solo ? "\n\nNo lo usa ningún otro producto: también desaparece del almacén." : ""}`)) return;
  const receta = (p.receta || []).filter((r) => r.insumoId !== insumoId), b = writeBatch(db);
  b.update(doc(db, "productos", p.id), { receta, alergenos: alergenosProd(receta), ingredientes: nombresIng(receta) });
  if (solo) {
    b.delete(doc(db, "insumos", insumoId));
    const c = compraDe(insumoId);
    if (c) { b.delete(doc(db, "compras", c.id)); if (c.gastoId) b.delete(doc(db, "movimientos", c.gastoId)); }
  }
  delete ed[p.id]?.c?.[insumoId];
  guardar(b.commit()); toast("Ingrediente quitado");
}

function guardarProd(id) {
  const p = S.productos.find((x) => x.id === id);
  if (!p) return;
  const tipo = tipoDe(p);
  if (tipo === "tapa") {
    const rt = recetaEditada(p);
    if (rt.some((r) => !Number.isFinite(r.cant) || r.cant < 0)) return toast("Revisa los números");
    guardar(setDoc(doc(db, "productos", id), { precio: 0, receta: rt, alergenos: alergenosProd(rt), ingredientes: nombresIng(rt) }, { merge: true }));
    delete ed[id]; document.activeElement?.blur(); pintar(); return toast("Guardado");
  }
  const receta = recetaEditada(p), precio = cent(valorVenta(p));
  if (!(Number.isFinite(precio) && precio >= 0 && String(valorVenta(p)).trim() !== "") || receta.some((r) => !Number.isFinite(r.cant) || r.cant < 0)) return toast("Revisa los números");
  if (!receta.some((r) => r.cant > 0)) return toast("Tiene que llevar algo de producto");
  guardar(setDoc(doc(db, "productos", id), { precio, receta, alergenos: alergenosProd(receta), ingredientes: nombresIng(receta) }, { merge: true }));
  delete ed[id]; document.activeElement?.blur(); pintar(); toast("Guardado");
}

function vCaja() {
  const ventas = S.movimientos.filter((m) => m.tipo === "venta"), cobros = S.movimientos.filter((m) => m.tipo === "cobroFiado");
  const suma = (l, k = "total") => l.reduce((s, m) => s + m[k], 0);
  const por = (met) => suma(S.movimientos.filter((m) => m.metodo === met));
  const fila = (t, v, clase = "") => `<div class="row"><span>${t}</span><b class="${clase}">${eur(v)}</b></div>`;
  const compras = S.movimientos.filter((m) => m.tipo === "compra");
  const vendido = suma(ventas), coste = suma(ventas, "coste"), gastos = suma(compras), ganado = vendido - coste;
  // Detalle por producto. Las ventas antiguas no guardaban el coste de cada línea: en ellas solo se ve lo vendido.
  const det = {};
  ventas.forEach((m) => (m.lineas || []).forEach((l) => {
    const d = (det[l.nombre] ||= { cant: 0, venta: 0, coste: 0, sinCoste: false });
    d.cant += l.cant; d.venta += l.precio * l.cant;
    if (typeof l.coste === "number") d.coste += l.coste * l.cant; else d.sinCoste = true;
  }));
  const productos = Object.entries(det).sort((a, b) => b[1].venta - a[1].venta).map(([nombre, d]) => `<div class="card row"><span>${d.cant} × ${esc(nombre)}<small>Vendido ${eur(d.venta)}${d.sinCoste ? "" : ` · me cuesta ${eur(d.coste)}`}</small></span>${d.sinCoste ? "" : `<b class="${d.venta - d.coste >= 0 ? "good" : "bad"}">${eur(d.venta - d.coste)}</b>`}</div>`).join("");
  return `<label>Día<input type="date" id="dia" value="${dia}"></label>
  <div class="card"><h2>Ganancia del día</h2>${fila("Vendido", vendido)}${fila("Coste de los productos vendidos", coste)}${fila("Compras a distribuidores", gastos)}${fila("<b>Beneficio</b>", ganado, ganado >= 0 ? "good" : "bad")}</div>
  <div class="card">${fila("Efectivo", por("efectivo"))}${fila("Tarjeta", por("tarjeta"))}${fila("Bizum", por("bizum"))}${fila("Dejado a deber", por("fiado"))}</div>
  ${productos ? `<h2>Por producto</h2>${productos}` : ""}
  <p><button class="d" data-a="reset">Poner los datos a cero</button></p>`;
}

/* ---------- Acciones ---------- */
// Cambia el nombre del producto (y el del artículo del almacén si es solo suyo y se llamaba igual).
function renombrarProd(p) {
  if (!p) return;
  formulario("Cambiar nombre", campo("nombre", "Nombre", p.nombre, 'maxlength="60"'), (v) => {
    const nombre = v.nombre.trim();
    if (!nombre) { toast("Escribe un nombre"); return false; }
    if (nombre === p.nombre) return;
    const b = writeBatch(db);
    b.update(doc(db, "productos", p.id), { nombre });
    insumosDe(p).filter((i) => i.nombre === p.nombre && !enUso(i.id, p.id)).forEach((i) => {
      b.update(doc(db, "insumos", i.id), { nombre });
      const c = compraDe(i.id); if (c) b.update(doc(db, "compras", c.id), { nombre });
    });
    guardar(b.commit()); toast("Nombre cambiado");
  });
}
// Borra el producto de la carta y del almacén (solo los artículos que no usa ningún otro producto), con sus compras.
function borrarProd(p) {
  if (!p) return;
  const solos = insumosDe(p).filter((i) => !enUso(i.id, p.id));
  if (!confirm(`¿Eliminar "${p.nombre}"?\n\nDesaparece de la carta${solos.length ? ` y del almacén (${solos.map((i) => i.nombre).join(", ")})` : ""}. No se puede deshacer.`)) return;
  const b = writeBatch(db);
  b.delete(doc(db, "productos", p.id));
  solos.forEach((i) => {
    b.delete(doc(db, "insumos", i.id));
    const c = compraDe(i.id);
    if (c) { b.delete(doc(db, "compras", c.id)); if (c.gastoId) b.delete(doc(db, "movimientos", c.gastoId)); }
  });
  guardar(b.commit()); toast("Eliminado");
}
function abrirCuenta(nombre, mesa) {
  const ref = nuevo("cuentas");
  cuentaId = ref.id; borrador = {};
  guardar(setDoc(ref, { nombre, mesa, estado: "abierta", total: 0, creada: Date.now() }));
  pintar();
}
function enviarPedido(c) {
  const lineas = Object.entries(borrador).filter(([, n]) => n > 0).map(([k, cant]) => {
    const p = S.productos.find((x) => x.id === pidDe(k)), sin = sinDe(k);
    if (!p) return null;
    const l = { productoId: p.id, nombre: p.nombre, cant, precio: tipoDe(p) === "tapa" ? 0 : p.precio, coste: costeProd(p, sin), consumo: (p.receta || []).filter((r) => r.cant > 0 && !sin.includes(r.insumoId)).map((r) => ({ insumoId: r.insumoId, cant: r.cant * cant })) };
    if (sin.length) l.sin = sin.map((id) => S.insumos.find((i) => i.id === id)?.nombre || id);
    return l;
  }).filter(Boolean);
  if (!lineas.length) return toast("Añade algún producto");
  // El stock pudo cambiar desde que se eligieron los productos: se vuelve a comprobar.
  const uso = usoBorrador();
  const faltan = S.insumos.filter((i) => uso[i.id] > i.stock + EPS).map((i) => i.nombre);
  if (faltan.length) return toast(`No queda suficiente: ${faltan.join(", ")}. Quita unidades del pedido.`);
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
    b.set(doc(db, "movimientos", c.id), { tipo: "venta", fecha: hoy(), creado: Date.now(), total: c.total, metodo, cliente: nombre, cuenta: c.nombre, coste: ps.reduce((s, p) => s + p.lineas.reduce((t, l) => t + l.coste * l.cant, 0), 0), lineas: ps.flatMap((p) => p.lineas.map((l) => ({ nombre: l.nombre, cant: l.cant, precio: l.precio, coste: l.coste }))) });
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
// Almacén: de cada artículo solo se cambia el precio del paquete, las unidades que trae y cuándo avisar (en bebidas y comidas).
function editarInsumo(i) {
  if (!i) return;
  const pk = packDe(i);
  formulario(`Editar ${i.nombre}`,
    campo("nombre", "Nombre", i.nombre, 'maxlength="60"')
    + campo("packUds", `Cantidad que trae cada paquete (${i.unidad})`, +pk.uds.toFixed(3), decimal)
    + campo("packPrecio", "Precio de cada paquete (€)", +(pk.precio / 100).toFixed(2), decimal)
    + campo("minimo", `Avisar cuando queden (${i.unidad})`, i.minimo ?? 0, decimal), (v) => {
    const uds = num(v.packUds), precio = Math.round(num(v.packPrecio) * 100), minimo = num(v.minimo), nombre = v.nombre.trim();
    if (!(uds > 0 && precio >= 0 && minimo >= 0 && nombre)) { toast("Revisa los datos"); return false; }
    const b = writeBatch(db);
    b.update(doc(db, "insumos", i.id), { nombre, packUds: uds, packPrecio: precio, coste: precio / uds, minimo });
    if (nombre !== i.nombre) {
      // La carta pública guarda los nombres de los ingredientes: se actualizan en cada producto que lo usa.
      const nuevos = S.insumos.map((x) => (x.id === i.id ? { ...x, nombre } : x));
      S.productos.filter((p) => p.receta?.some((r) => r.insumoId === i.id)).forEach((p) => b.update(doc(db, "productos", p.id), { ingredientes: nombresIng(p.receta, nuevos) }));
      if (compraDe(i.id)) b.update(doc(db, "compras", i.id), { nombre });
    }
    guardar(b.commit());
  });
}
// Quita el artículo del almacén, de las recetas de los productos que lo llevan y sus compras.
function borrarInsumo(i) {
  if (!i) return;
  const usan = S.productos.filter((p) => p.receta?.some((r) => r.insumoId === i.id));
  if (!confirm(`¿Eliminar "${i.nombre}" del almacén?${usan.length ? `\n\nSe quita también de: ${usan.map((p) => p.nombre).join(", ")}.` : ""}\nNo se puede deshacer.`)) return;
  const b = writeBatch(db), resto = S.insumos.filter((x) => x.id !== i.id);
  b.delete(doc(db, "insumos", i.id));
  usan.forEach((p) => {
    const receta = p.receta.filter((r) => r.insumoId !== i.id);
    b.update(doc(db, "productos", p.id), { receta, alergenos: alergenosProd(receta, resto), ingredientes: nombresIng(receta, resto) });
  });
  const c = compraDe(i.id);
  if (c) { b.delete(doc(db, "compras", c.id)); if (c.gastoId) b.delete(doc(db, "movimientos", c.gastoId)); }
  guardar(b.commit()); toast("Eliminado del almacén");
}
// Sala o cocina marcan un artículo para comprar: solo se apunta en la lista de Compras (gestión). No cambia el stock.
function pedirCompra(i) {
  if (!i) return;
  if (compraDe(i.id)) return toast(`${i.nombre}: ya está en compras`);
  guardar(setDoc(doc(db, "compras", i.id), { nombre: i.nombre, unidad: i.unidad, estado: "pendiente", creado: Date.now() }));
  toast(`${i.nombre}: apuntado en Compras`);
}
function vCompras() {
  const l = [...S.compras].sort((a, b) => a.creado - b.creado);
  const proc = l.filter((c) => c.estado === "enproceso"), pend = l.filter((c) => c.estado !== "enproceso");
  const pendiente = (c) => { const i = S.insumos.find((x) => x.id === c.id), pk = i && packDe(i); return `<div class="card row"><span>${esc(c.nombre)}<small>${i ? `Quedan ${cantidad(i)} · paquete de ${sumaUds(pk.uds, esc(i.unidad))} por ${eur(pk.precio)}` : "Artículo borrado del almacén"}</small></span>${i ? `<button class="p" data-a="realizar" data-id="${esc(c.id)}">Realizar compra</button>` : ""}<button class="d" data-a="quitarcompra" data-id="${esc(c.id)}">Quitar</button></div>`; };
  const enProc = (c) => `<div class="card row"><span>${esc(c.nombre)}<small class="warn">En proceso · ${c.packs > 1 ? c.packs + " paquetes · " : ""}llegan ${sumaUds(c.uds, esc(c.unidad))} · ${eur(c.importe || 0)}</small></span><button class="p" data-a="recibida" data-id="${esc(c.id)}">Compra recibida</button><button class="d" data-a="cancelarcompra" data-id="${esc(c.id)}">Cancelar</button></div>`;
  return `<h2>Por comprar</h2>${pend.map(pendiente).join("") || "<p>No hay nada por comprar.</p>"}<h2>En proceso${proc.length ? ` · ${eur(proc.reduce((t, c) => t + (c.importe || 0), 0))}` : ""}</h2>${proc.map(enProc).join("") || "<p>No hay compras en proceso.</p>"}`;
}
// Se elige cuántos paquetes se compran (cada uno trae las unidades y cuesta el precio que tenga en Almacén). Hasta que llega, la compra queda "En proceso".
function realizarCompra(i) {
  if (!i || enProceso(i.id)) return;
  const pk = packDe(i);
  const resumen = (n) => Number.isInteger(n) && n >= 1 ? `${n} ${n === 1 ? "paquete" : "paquetes"} · llegan ${sumaUds(n * pk.uds, esc(i.unidad))} · <b>${eur(n * pk.precio)}</b>` : "Escribe un número de paquetes (1 o más)";
  formulario(`Comprar ${i.nombre}`, `<small>Cada paquete: ${sumaUds(pk.uds, esc(i.unidad))} por ${eur(pk.precio)}</small>${campo("packs", "¿Cuántos paquetes compras?", "1", 'type="number" min="1" step="1" inputmode="numeric"')}<p id="totcompra">${resumen(1)}</p>`, (v) => {
    const n = Number(v.packs);
    if (!(Number.isInteger(n) && n >= 1)) { toast("Pon un número de paquetes (1 o más)"); return false; }
    const gastoId = nuevo("movimientos").id, b = writeBatch(db);
    b.set(doc(db, "compras", i.id), { nombre: i.nombre, unidad: i.unidad, estado: "enproceso", packs: n, uds: n * pk.uds, importe: n * pk.precio, gastoId, creado: compraDe(i.id)?.creado ?? Date.now(), comprado: Date.now() });
    b.set(doc(db, "movimientos", gastoId), { tipo: "compra", fecha: hoy(), creado: Date.now(), total: n * pk.precio, coste: 0, concepto: `${n} × ${i.nombre}` });
    guardar(b.commit());
    toast(`Compra realizada: ${n} ${n === 1 ? "paquete" : "paquetes"} de ${i.nombre} (${sumaUds(n * pk.uds, i.unidad)}) por ${eur(n * pk.precio)}`);
  });
  $("#dlg input[name=packs]").oninput = (e) => ($("#totcompra").innerHTML = resumen(Number(e.target.value)));
}
function compraRecibida(c) {
  if (!c || c.estado !== "enproceso") return;
  const i = S.insumos.find((x) => x.id === c.id), uds = c.uds ?? (i ? packDe(i).uds : 0);
  const b = writeBatch(db);
  if (i) b.update(doc(db, "insumos", i.id), { stock: increment(uds) });
  b.delete(doc(db, "compras", c.id));
  guardar(b.commit());
  toast(`Recibido: ${sumaUds(uds, c.unidad)} de ${c.nombre}`);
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
  formulario("Poner a cero", `<p class="bad">No se puede deshacer. Cerrad la app en el otro dispositivo.</p><label>Qué quieres borrar<select name="que" required><option value="">— elige —</option><option value="ventas">Ventas, cuentas, pedidos y fiados</option><option value="almacen">Unidades en el almacén</option><option value="reservas">Reservas</option></select></label>${campoClave}`, ({ que, clave }, form) => {
    const boton = form.querySelector("button.p");
    boton.disabled = true;
    comprobarClave(clave).then(async (ok) => {
      if (!ok) return (boton.disabled = false);
      try {
        // Reconecta para que la base de datos use la sesión recién comprobada.
        await disableNetwork(db);
        await enableNetwork(db);
        // ventas: borra ventas, gastos de compras, cuentas, pedidos, fiados y compras (por hacer y en proceso). almacen: unidades a 0 y sin compras por hacer ni en proceso.
        const ops = [];
        if (que === "ventas") {
          const refs = (await Promise.all(["movimientos", "pedidos", "cuentas", "fiados", "compras"].map((c) => getDocsFromServer(collection(db, c))))).flatMap((s) => s.docs.map((d) => d.ref));
          refs.forEach((r) => ops.push((b) => b.delete(r)));
        } else if (que === "reservas") {
          (await getDocsFromServer(collection(db, "reservas"))).docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
        } else {
          const [ins, com] = await Promise.all(["insumos", "compras"].map((c) => getDocsFromServer(collection(db, c))));
          ins.docs.forEach((d) => ops.push((b) => b.update(d.ref, { stock: 0 })));
          com.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
        }
        for (let i = 0; i < ops.length; i += 400) {
          const b = writeBatch(db);
          ops.slice(i, i + 400).forEach((f) => f(b));
          await b.commit();
        }
        borrador = {}; desplegados.clear(); $("#dlg").close(); toast(que === "ventas" ? "Ventas a cero" : que === "reservas" ? "Reservas borradas" : "Almacén a 0");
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
  const t = e.target, ep = t.closest(".edprod");
  if (ep) {
    const p = S.productos.find((x) => x.id === ep.dataset.id), d = (ed[ep.dataset.id] ||= { c: {} });
    if (t.name === "venta") d.venta = t.value; else if (t.dataset.ing) d.c[t.dataset.ing] = t.value;
    if (p) ep.querySelector(".res").innerHTML = resultadoProd(p);
    return;
  }
};
$("#main").addEventListener("submit", (e) => {
  if (e.target.classList.contains("edprod")) { e.preventDefault(); guardarProd(e.target.dataset.id); }
});
$("#main").onchange = (e) => {
  const t = e.target;
  if (t.id === "dia" && t.value) verDia(t.value);
};
$("#main").onclick = (e) => {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  const { a, id, n } = b.dataset;
  const c = S.cuentas.find((x) => x.id === cuentaId);
  const por = (l) => l.find((x) => x.id === id);
  // Cocina trabaja con las mesas igual que sala; solo el número de mesas lo cambia sala.
  if (perfil === "cocina" && a === "mesas") return;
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
    borrarinsumo: () => borrarInsumo(por(S.insumos)),
    realizar: () => realizarCompra(por(S.insumos)),
    recibida: () => compraRecibida(por(S.compras)),
    cancelarcompra: () => {
      if (!confirm("¿Cancelar esta compra en proceso?")) return;
      const b = writeBatch(db), c = compraDe(id);
      b.delete(doc(db, "compras", id));
      if (c?.gastoId) b.delete(doc(db, "movimientos", c.gastoId)); // el gasto deja de contar
      guardar(b.commit());
    },
    nuevatapa: nuevaTapa,
    nuevoing: () => nuevoIngTapa(por(S.productos)),
    quitaring: () => quitarIngTapa(por(S.productos), b.dataset.ing),
    irid: () => document.getElementById(n)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    ir: () => ir(b.dataset.v),
    irtipo: () => document.getElementById(`tipo-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    sonido: () => { sonar(); setTimeout(pintar, 400); },
    ircat: () => document.getElementById(`cat-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    comprar: () => pedirCompra(por(S.insumos)),
    comprarprod: () => comprarProducto(por(S.productos)),
    quitarcompra: () => guardar(deleteDoc(doc(db, "compras", id))),
    sin: () => quitarIngredientes(por(S.productos)),
    llego: () => llegadaReserva(por(S.reservas)),
    nuevareserva: () => formReserva(null),
    editarreserva: () => formReserva(por(S.reservas)),
    borrarreserva: () => { const r = por(S.reservas); if (r && confirm(`¿Eliminar la reserva de ${r.nombre}?`)) guardar(deleteDoc(doc(db, "reservas", r.id))); },
    renombrar: () => renombrarProd(por(S.productos)),
    borrarprod: () => borrarProd(por(S.productos)),
    reset: ponerACero,
  };
  acciones[a]?.();
};
// Marca los ingredientes que NO lleva (p. ej. sin queso): se apunta una unidad aparte y cocina lo ve en Pendientes.
function quitarIngredientes(p) {
  if (!p) return;
  const is = insumosDe(p).filter((i, n, a) => a.indexOf(i) === n && (p.receta.find((r) => r.insumoId === i.id)?.cant || 0) > 0);
  formulario(`${p.nombre}: marca lo que NO lleva`, is.map((i) => `<label style="display:flex;gap:10px;align-items:center;font-size:16px;color:inherit"><input type="checkbox" style="width:auto" data-sin="${esc(i.id)}"> ${esc(i.nombre)}</label>`).join(""), (_, form) => {
    const sin = [...form.querySelectorAll("[data-sin]:checked")].map((x) => x.dataset.sin);
    if (!sin.length) { toast("Marca algún ingrediente"); return false; }
    if (sin.length >= is.length) { toast("Tiene que llevar algo"); return false; }
    if (disponibles(p, usoBorrador()) < 1) { toast(`No queda más ${p.nombre}`); return false; }
    const k = `${p.id}#${sin.sort().join(",")}`;
    borrador[k] = (borrador[k] || 0) + 1;
    const y = scrollY; pintar(); scrollTo(0, y);
  });
}
function sumar(boton, d) {
  const k = boton.dataset.k, p = S.productos.find((x) => x.id === pidDe(k));
  if (!p) return;
  if (d > 0 && disponibles(p, usoBorrador()) < 1) return toast(`No queda más ${p.nombre}`);
  borrador[k] = Math.max(0, (borrador[k] || 0) + d);
  if (!borrador[k]) delete borrador[k];
  const y = scrollY; pintar(); scrollTo(0, y);
}

const red = () => ($("#net").textContent = navigator.onLine ? "" : "Sin conexión");
addEventListener("online", red); addEventListener("offline", red); red();
setInterval(() => { if (!$("#dlg").open && vista !== "caja") pintar(); }, 30000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
