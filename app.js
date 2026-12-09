import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut, EmailAuthProvider, reauthenticateWithCredential } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, query, where, writeBatch, setDoc, deleteDoc, increment, getDocsFromServer, disableNetwork, enableNetwork } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { firebaseConfig, USUARIOS } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// El dinero se guarda en céntimos para evitar errores de redondeo.
const ALERGENOS = ["Gluten", "Crustáceos", "Huevo", "Pescado", "Cacahuetes", "Soja", "Lácteos", "Frutos de cáscara", "Apio", "Mostaza", "Sésamo", "Sulfitos", "Altramuces", "Moluscos"];
const S = { insumos: [], productos: [], cuentas: [], pendientes: [], pedidos: [], fiados: [], movimientos: [], compras: [], mesas: 8 };
let pendVistos = null, audio = null;
let vista = null, perfil = null, cuentaId = null, dia = hoy(), unsubs = [], unsubCaja = null, borrador = {}, sinSel = {};
// Cada dispositivo entra con su cuenta (correo en USUARIOS) y solo ve y carga lo suyo.
// Los permisos de verdad están en firestore.rules; esto solo ordena la pantalla.
const PERFIL = {
  cocina:  { inicio: "pendientes", vistas: ["pendientes", "mesas", "stock", "fiados"], datos: ["insumos", "productos", "cuentas", "pendientes", "pedidos", "fiados", "config", "compras"] },
  sala:    { inicio: "mesas", vistas: ["mesas", "productos", "fiados"], datos: ["insumos", "productos", "cuentas", "pendientes", "pedidos", "fiados", "config", "compras"] },
  gestion: { inicio: "bebidas", vistas: ["bebidas", "comidas", "tapas", "almacen", "compras", "caja", "fiados"], datos: ["insumos", "productos", "fiados", "caja", "compras"] },
};
const TITULOS = { mesas: "Mesas", pendientes: "Pendientes", stock: "Stock y avisos", fiados: "Fiados", productos: "Carta", bebidas: "Bebidas", comidas: "Comidas", tapas: "Tapas", almacen: "Almacén", compras: "Compras", caja: "Caja" };
const desplegados = new Set();
const calcVacio = () => ({ id: "", nombre: "", pack: "", uds: "", venta: "", categoria: "Otros", categoriaNueva: "", alergenos: [] });
let calc = calcVacio();
// Comidas y tapas: se montan con ingredientes del almacén (filas de ingrediente + cantidad).
const recVacio = (tipo) => ({ tipo, id: "", nombre: "", categoria: "Otros", categoriaNueva: "", venta: "", filas: [{ insumoId: "", cant: "" }], alergenos: [] });
const rec = { comida: recVacio("comida"), tapa: recVacio("tapa") };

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
// Tipos de producto: bebida, comida y tapa. Cada tipo tiene sus propias categorías (subcategorías para el cliente).
// Las de siempre van primero y en este orden; las que invente la gente, después; "Otros", al final.
const TIPOS = { bebida: "Bebidas", comida: "Comidas", tapa: "Tapas" };
const CATS = {
  bebida: ["Cervezas y vinos", "Refrescos", "Zumos", "Bebidas alcohólicas", "Cafés e infusiones", "Otros"],
  comida: ["Bocadillos y tostas", "Hamburguesas", "Raciones", "Helados y postres", "Otros"],
  tapa: ["Tapas frías", "Tapas calientes", "Otros"],
};
// Los productos antiguos no tienen tipo: se deduce de su categoría (igual que en carta.html).
const tipoDe = (p) => {
  if (TIPOS[p.tipo]) return p.tipo;
  const c = (p.categoria || "").toLowerCase();
  if (/tapa/.test(c)) return "tapa";
  if (/bebida|cerveza|vino|refresco|zumo|caf[eé]|agua|copa|licor/.test(c)) return "bebida";
  if (/bocadillo|bocata|raci[oó]n|hamburgues|helado|postre|comida|tosta|plato/.test(c)) return "comida";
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
    const l = lista.filter((p) => tipoDe(p) === t);
    return `<h2 id="tipo-${t}" class="tipo">${TIPOS[t]}</h2>` + ordenCats(l.map(catDe), t).map((k) => `<h3>${esc(k)}</h3>` + l.filter((p) => catDe(p) === k).sort(porNombre).map(fila).join("")).join("");
  }).join("");
};
// Coste de un producto. "sin" = ingredientes que el cliente no quiere (no se gastan ni cuestan).
const costeProd = (p, sin = []) => Math.round((p.receta || []).filter((r) => !sin.includes(r.insumoId)).reduce((s, r) => s + r.cant * (S.insumos.find((i) => i.id === r.insumoId)?.coste || 0), 0));
const marcar = (l, t) => (t.checked ? [...new Set([...l, t.value])] : l.filter((x) => x !== t.value));
const bloqueAlergenos = (sel, id) => `<details data-id="${id}" ${desplegados.has(id) ? "open" : ""}><summary>Alérgenos (se ven en la carta de clientes)</summary>${ALERGENOS.map((a) => `<label class="check"><input type="checkbox" name="alerg" value="${a}" ${sel.includes(a) ? "checked" : ""}> ${a}</label>`).join("")}</details>`;
// Desplegable con los ingredientes de un producto (solo se muestra si lleva más de uno, o siempre con cantidades en gestión).
const detalleIng = (p, conCant) => {
  const l = (p.receta || []).map((r) => ({ r, i: S.insumos.find((x) => x.id === r.insumoId) })).filter((x) => x.i);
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
  unsubs.forEach((u) => u()); unsubs = []; pendVistos = null;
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
  const col = (k, ref) => escuchar(ref, (s) => { S[k] = s.docs.map((d) => ({ id: d.id, ...d.data(), ...(k === "pendientes" ? { _local: d.metadata.hasPendingWrites } : {}) })); if (k === "pendientes") avisarNuevos(); pintar(); });
  const fuentes = {
    insumos: () => col("insumos", collection(db, "insumos")),
    productos: () => col("productos", collection(db, "productos")),
    cuentas: () => col("cuentas", query(collection(db, "cuentas"), where("estado", "==", "abierta"))),
    pendientes: () => col("pendientes", query(collection(db, "pedidos"), where("estado", "==", "pendiente"))),
    pedidos: () => col("pedidos", query(collection(db, "pedidos"), where("abierta", "==", true))),
    fiados: () => col("fiados", collection(db, "fiados")),
    compras: () => col("compras", collection(db, "compras")),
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
  if (document.activeElement?.matches("#calc input, #calc select, #rec input, #rec select")) return;
  const avisos = bajos().length;
  if ($("#npend")) $("#npend").textContent = S.pendientes.length || "";
  if ($("#navisos")) $("#navisos").textContent = avisos || "";
  if ($("#ncompras")) $("#ncompras").textContent = S.compras.length || "";
  $("#punto").hidden = !((perfil === "cocina" && (S.pendientes.length || avisos)) || (perfil === "gestion" && S.compras.length));
  $("#titulo").textContent = vista === "mesas" ? "Piscina de Albendea" : TITULOS[vista];
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.v === vista));
  const c = S.cuentas.find((x) => x.id === cuentaId);
  const vistas = { mesas: vMesas, pendientes: vPendientes, stock: vStock, fiados: vFiados, productos: vProductos, bebidas: vBebidas, comidas: () => vReceta("comida"), tapas: () => vReceta("tapa"), almacen: vAlmacen, compras: vCompras, caja: vCaja };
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
  const usos = S.insumos.map((i) => {
    const cants = S.productos.flatMap((p) => (p.receta || []).filter((r) => r.insumoId === i.id && r.cant > 0).map((r) => r.cant));
    return cants.length ? { i, m: Math.min(...cants) } : null;
  }).filter(Boolean);
  const agot = usos.filter(({ i, m }) => i.stock + EPS < m).map((x) => x.i).sort(porNombre);
  const poco = usos.filter(({ i, m }) => !(i.stock + EPS < m) && i.stock <= i.minimo).map((x) => x.i).sort(porNombre);
  return (agot.length ? `<div class="card alerta"><b>Ya no queda: ${agot.map((i) => esc(i.nombre)).join(", ")}.</b><small>Lo que lo lleve no se puede pedir.</small></div>` : "")
    + (poco.length ? `<div class="card aviso"><b>Queda poco: ${poco.map((i) => esc(i.nombre)).join(", ")}.</b><small>Ya toca comprar.</small></div>` : "");
}
function vMesas() {
  let h = avisosInsumos() + '<div class="grid">';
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
  const activar = perfil !== "cocina" ? "" : sonidoListo() ? '<p><button data-a="sonido">🔔 Probar sonido</button></p>' : '<button class="p" data-a="sonido">🔔 Toca aquí para activar el sonido de los pedidos</button>';
  return (sonidoListo() ? "" : activar) + avisosInsumos() + "<h2>Por servir (el más antiguo primero)</h2>" + (ps.map((p) => {
    const n = p.lineas.reduce((t, l) => t + l.cant, 0);
    return `<div class="card"><details data-id="${p.id}" ${desplegados.has(p.id) ? "open" : ""}><summary><b>${esc(p.etiqueta)}</b> · <span class="${mins(p.creado) >= 10 ? "bad" : ""}">${mins(p.creado)} min</span> · ${n} ${n === 1 ? "producto" : "productos"}</summary><ul>${p.lineas.map((l) => `<li>${l.cant} × ${esc(l.nombre)}${l.sin?.length ? ` <b class="bad">SIN ${l.sin.map(esc).join(", ")}</b>` : ""}</li>`).join("")}</ul></details><button class="p" data-a="servir" data-id="${p.id}">Servido</button></div>`;
  }).join("") || "<p>No hay nada pendiente.</p>") + (sonidoListo() ? activar : "");
}
// Las líneas del borrador se identifican por "idProducto" o por "idProducto~idIngrediente,idIngrediente" cuando el cliente quita ingredientes.
const partirClave = (k) => { const [id, s = ""] = k.split("~"); return { id, sin: s.split(",").filter(Boolean) }; };
const claveLinea = (id, sin) => (sin.length ? `${id}~${[...sin].sort().join(",")}` : id);
// Unidades que se pueden pedir aún de un producto según el almacén (menos lo ya elegido en el borrador).
// Infinity = el producto no gasta ningún artículo del almacén, así que no tiene límite.
const EPS = 1e-9;
function usoBorrador() {
  const t = {};
  Object.entries(borrador).forEach(([k, n]) => {
    const { id, sin } = partirClave(k);
    const p = S.productos.find((x) => x.id === id);
    if (p && n > 0) (p.receta || []).filter((r) => !sin.includes(r.insumoId)).forEach((r) => (t[r.insumoId] = (t[r.insumoId] || 0) + r.cant * n));
  });
  return t;
}
function disponibles(p, uso = {}, sin = []) {
  let m = Infinity;
  (p.receta || []).forEach((r) => {
    if (sin.includes(r.insumoId)) return;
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
  const boton = ps.length ? '<button class="p" data-a="cobrar">Cobrar</button>' : '<button class="p" data-a="liberar">Liberar</button>';
  const lista = ps.map((p) => `<div class="card row"><span>${textoLineas(p)}<small>${p.estado === "pendiente" ? `Pendiente · ${mins(p.creado)} min` : "Servido"}</small></span><button class="d" data-a="anular" data-id="${p.id}">Anular</button></div>`).join("");
  const uso = usoBorrador();
  const aviso = avisosInsumos();
  const fila = (p) => {
    const comp = (p.receta || []).length > 1;
    const libres = disponibles(p, uso), sin = disponibles(p) === 0;
    const estado = sin ? `<b class="bad">Falta ${faltantes(p).map(esc).join(", ") || "stock"}</b>` : comp ? (libres === 0 ? '<b class="bad">No quedan más</b>' : "") : libres === Infinity ? "" : libres === 0 ? '<b class="bad">No quedan más</b>' : `Quedan ${libres}`;
    const info = `${eur(p.precio)}${estado ? " · " + estado : ""}`;
    if (!comp) {
      const n = borrador[p.id] || 0;
      return `<div class="card row ${sin ? "agotado" : ""}"><span>${esc(p.nombre)}<small>${info}</small></span><button data-a="menos" data-k="${p.id}" ${n ? "" : "disabled"}>−</button><output>${n}</output><button data-a="mas" data-k="${p.id}" ${libres < 1 ? "disabled" : ""}>+</button></div>`;
    }
    // Comida o tapa con varios ingredientes: se desmarca el que el cliente no quiera y se añade.
    const quita = new Set(sinSel[p.id] || []);
    const libresSel = disponibles(p, uso, [...quita]);
    const ing = `<details data-id="ing-${p.id}" ${desplegados.has("ing-" + p.id) ? "open" : ""}><summary>Ingredientes (desmarca el que no quiera)</summary>${p.receta.map((r) => { const i = S.insumos.find((x) => x.id === r.insumoId); return i ? `<label class="check"><input type="checkbox" data-sin="${p.id}" value="${r.insumoId}" ${quita.has(r.insumoId) ? "" : "checked"}> ${esc(i.nombre)}</label>` : ""; }).join("")}</details>`;
    const lineas = Object.entries(borrador).filter(([k, n]) => n > 0 && partirClave(k).id === p.id).map(([k, n]) => {
      const nom = partirClave(k).sin.map((id) => S.insumos.find((i) => i.id === id)?.nombre || "").filter(Boolean);
      return `<div class="row sub"><span><b>${n}</b> × ${nom.length ? `sin ${esc(nom.join(", "))}` : "completo"}</span><button data-a="menos" data-k="${esc(k)}">−</button><button data-a="mas" data-k="${esc(k)}" ${disponibles(p, uso, partirClave(k).sin) < 1 ? "disabled" : ""}>+</button></div>`;
    }).join("");
    return `<div class="card ${sin ? "agotado" : ""}"><div class="row"><span>${esc(p.nombre)}<small>${info}</small>${ing}</span><button class="p" data-a="agregar" data-id="${p.id}" ${libresSel < 1 ? "disabled" : ""}>+ Añadir${quita.size ? " (con cambios)" : ""}</button></div>${lineas}</div>`;
  };
  const pedido = `<h2>Nuevo pedido</h2>${agrupar(S.productos, fila) || "<p>Primero dad de alta productos.</p>"}<button class="p" data-a="enviar">Apuntar pedido</button>`;
  return `${aviso}<div class="row"><button data-a="volver">← Volver</button><b>${esc(c.nombre)} · ${eur(c.total)}</b>${boton}</div>${lista}${pedido}`;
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
  return "<h2>Carta</h2>" + (agrupar(S.productos, (p) => `<div class="card row"><span>${esc(p.nombre)}${detalleIng(p)}</span><b>${eur(p.precio)}</b>${botonComprarProducto(p)}</div>`) || "<p>Todavía no hay productos.</p>");
}
// Almacén (solo gestión): ingredientes y artículos con su stock, coste y límite de aviso.
function vAlmacen() {
  const almacen = [...S.insumos].sort(porNombre).map((i) => `<div class="card row"><span>${esc(i.nombre)}<small class="${i.stock <= i.minimo ? "bad" : ""}">Quedan ${cantidad(i)}${i.stock <= i.minimo ? " · reponer" : ""}</small><small>Coste ${(i.coste / 100).toLocaleString("es-ES", { maximumFractionDigits: 4 })} € por ${esc(i.unidad)} · aviso en ${i.minimo}</small></span><button data-a="compra" data-id="${i.id}">Registrar compra</button><button data-a="insumo" data-id="${i.id}">Editar</button></div>`).join("");
  return `<div class="row"><h2>Almacén</h2><button class="p" data-a="insumo">+ Artículo</button></div><small>Aquí das de alta los ingredientes (pan, carne, lechuga, barriles, latas…) que luego usan las bebidas, comidas y tapas.</small>${almacen || "<p>No hay artículos en el almacén.</p>"}${botonEjemplos()}`;
}
// Stock y avisos de cocina, en una sola pantalla y solo lectura. Los límites se cambian en Carta y stock > Editar artículo (sala).
const cantidad = (i) => `${+i.stock.toFixed(2)} ${esc(i.unidad)}`;
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre);
const botonComprar = (i) => S.compras.some((c) => c.id === i.id) ? '<button disabled>En compras ✓</button>' : `<button data-a="comprar" data-id="${i.id}">Comprar</button>`;
function vStock() {
  const avisos = bajos().sort(porNombre).map((i) => `<div class="card alerta row"><span><b>${esc(i.nombre)}</b><small>Quedan ${cantidad(i)} · aviso en ${i.minimo} ${esc(i.unidad)}</small></span>${botonComprar(i)}</div>`).join("") || "<p>No hay avisos.</p>";
  const todo = [...S.insumos].filter((i) => !(i.retirado && !enUso(i.id))).sort(porNombre).map((i) => `<div class="card row"><span>${esc(i.nombre)}<small class="${i.stock <= i.minimo ? "bad" : ""}">Quedan ${cantidad(i)}${i.stock <= i.minimo ? " · reponer" : ""}</small></span>${botonComprar(i)}</div>`).join("") || "<p>No hay artículos en el almacén.</p>";
  return `<h2>Avisos de stock bajo</h2>${avisos}<h2>Todo el stock</h2>${todo}`;
}
const esSencillo = (p) => p.receta?.length === 1 && p.receta[0].cant === 1 && S.insumos.some((i) => i.id === p.receta[0].insumoId);
function listaMargenes(tipo) {
  const lista = S.productos.filter((p) => tipoDe(p) === tipo);
  return `<h2>Margen de ${tipo === "bebida" ? "cada bebida" : tipo === "tapa" ? "cada tapa" : "cada comida"}</h2>` + (chipsCat(lista, tipo) + porCategorias(lista, (p) => {
    const c = costeProd(p), m = p.precio - c;
    return `<div class="card row"><span>${esc(p.nombre)}<small>Precio ${eur(p.precio)} · coste ${eur(c)}</small><span class="${m > 0 ? "good" : "bad"}">Margen ${eur(m)} (${p.precio ? Math.round((m / p.precio) * 100) : 0} %)</span>${detalleIng(p, true)}</span><button data-a="editar" data-id="${p.id}">Editar</button><button class="d" data-a="borrar" data-id="${p.id}">Borrar</button></div>`;
  }, tipo) || "<p>Todavía no hay nada.</p>");
}
// Bebidas que se venden tal cual se compran (gastan 1 unidad de un artículo).
const sencillos = () => S.productos.filter((p) => tipoDe(p) === "bebida" && esSencillo(p));
function resultado() {
  const pack = num(calc.pack), uds = num(calc.uds), venta = num(calc.venta);
  if (!(calc.pack && calc.venta && pack >= 0 && uds > 0 && venta >= 0)) return "<p>Rellena los tres números para ver el beneficio.</p>";
  const coste = pack / uds, gana = venta - coste;
  const fila = (t, v) => `<div class="row"><span>${t}</span><b class="${gana > 0 ? "good" : "bad"}">${v}</b></div>`;
  return `<div class="row"><span>Coste por unidad</span><b>${eur(coste * 100)}</b></div>` + fila("Beneficio por unidad", eur(gana * 100)) + fila(`Beneficio vendiendo las ${esc(calc.uds)}`, eur(gana * uds * 100)) + fila("Margen sobre la venta", `${venta ? Math.round((gana / venta) * 100) : 0} %`);
}
function vBebidas() {
  return `<h2>Calcular beneficio</h2><form id="calc" class="card">
  <label>Producto<select id="cprod"><option value="">— Nuevo producto —</option>${sencillos().map((p) => `<option value="${p.id}" ${p.id === calc.id ? "selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></label>
  ${campo("nombre", "Nombre", calc.nombre)}
  ${selectorCategoria(calc.categoria, calc.categoriaNueva, "bebida")}
  ${campo("pack", "Precio del distribuidor por todo el paquete (€)", calc.pack, decimal)}
  ${campo("uds", "Unidades que trae el paquete", calc.uds, 'type="number" min="1" step="1"')}
  ${campo("venta", "Precio de venta de una unidad (€)", calc.venta, decimal)}
  ${bloqueAlergenos(calc.alergenos, "alerg-calc")}
  <div id="res">${resultado()}</div>
  <p><button class="p">${calc.id ? "Guardar cambios" : "Guardar como producto nuevo"}</button></p>
  <small>${calc.id ? "Actualiza nombre, coste y precio. El stock no cambia." : "Se añade a la carta, con las unidades del paquete como stock inicial."}</small></form>
  <p><button data-a="nuevabebida">+ Bebida con ingredientes (caña, copa, cóctel…)</button></p>${listaMargenes("bebida")}`;
}
function elegirCalc(id) {
  const p = S.productos.find((x) => x.id === id);
  const i = p && S.insumos.find((x) => x.id === p.receta[0].insumoId);
  const uds = i?.packUds || 1;
  calc = p ? { id, nombre: p.nombre, pack: String(+((i.coste * uds) / 100).toFixed(2)), uds: String(uds), venta: (p.precio / 100).toFixed(2), categoria: catDe(p), categoriaNueva: "", alergenos: [...(p.alergenos || [])] } : calcVacio();
  document.activeElement?.blur();
  pintar();
}
function guardarCalc() {
  const uds = num(calc.uds), coste = (num(calc.pack) / uds) * 100, nombre = calc.nombre.trim();
  if (!(nombre && uds > 0 && coste >= 0 && cent(calc.venta) >= 0)) return toast("Revisa los datos");
  const categoria = normCat(calc.categoriaNueva, "bebida") || calc.categoria || "Otros";
  const p = S.productos.find((x) => x.id === calc.id);
  const b = writeBatch(db);
  if (p) {
    const i = S.insumos.find((x) => x.id === p.receta[0].insumoId);
    b.update(doc(db, "insumos", i.id), { coste, packUds: uds, ...(i.nombre === p.nombre && { nombre }) });
    b.update(doc(db, "productos", p.id), { nombre, tipo: "bebida", precio: cent(calc.venta), categoria, alergenos: calc.alergenos });
  } else {
    const art = nuevo("insumos"), prod = nuevo("productos");
    b.set(art, { nombre, unidad: "ud", coste, packUds: uds, stock: uds, minimo: 0 });
    b.set(prod, { nombre, tipo: "bebida", categoria, precio: cent(calc.venta), receta: [{ insumoId: art.id, cant: 1 }], alergenos: calc.alergenos });
    // El formulario se queda en "Nuevo producto", vacío, para no pisar sin querer uno ya creado.
    calc = calcVacio();
  }
  document.activeElement?.blur();
  guardar(b.commit()); pintar(); toast(p ? "Cambios guardados" : "Producto añadido a la carta");
}

/* ---------- Comidas y tapas: se montan con ingredientes del almacén ---------- */
const tipoVista = () => (vista === "tapas" ? "tapa" : "comida");
function resultadoReceta(r) {
  const venta = num(r.venta);
  const filas = r.filas.map((f) => ({ i: S.insumos.find((x) => x.id === f.insumoId), c: num(f.cant) })).filter((f) => f.i && f.c > 0);
  if (!r.venta || !(venta >= 0) || !filas.length) return "<p>Pon los ingredientes y el precio de venta para ver el beneficio.</p>";
  const coste = filas.reduce((s, f) => s + f.c * f.i.coste, 0) / 100, gana = venta - coste;
  const fila = (t, v) => `<div class="row"><span>${t}</span><b class="${gana > 0 ? "good" : "bad"}">${v}</b></div>`;
  const sinCoste = filas.some((f) => !f.i.coste) ? '<small class="warn">Algún ingrediente no tiene el coste puesto en el Almacén: cuenta como 0 €.</small>' : "";
  return `<div class="row"><span>Coste de los ingredientes</span><b>${eur(coste * 100)}</b></div>` + fila("Beneficio por unidad", eur(gana * 100)) + fila("Margen sobre la venta", `${venta ? Math.round((gana / venta) * 100) : 0} %`) + sinCoste;
}
function vReceta(tipo) {
  const r = rec[tipo], lista = S.productos.filter((p) => tipoDe(p) === tipo).sort(porNombre);
  const opts = (sel) => '<option value="">— ingrediente —</option>' + [...S.insumos].filter((i) => i.id === sel || !(i.retirado && !enUso(i.id))).sort(porNombre).map((i) => `<option value="${i.id}" ${i.id === sel ? "selected" : ""}>${esc(i.nombre)} (${esc(i.unidad)})</option>`).join("");
  const filas = r.filas.map((f, k) => { const i = S.insumos.find((x) => x.id === f.insumoId); return `<div class="row"><span><select name="ing" data-k="${k}">${opts(f.insumoId)}</select></span><input name="cant" data-k="${k}" placeholder="Cantidad${i ? ` (${esc(i.unidad)})` : ""}" value="${esc(f.cant)}" ${decimal} style="width:130px"><button type="button" class="d" data-a="quitaring" data-k="${k}" aria-label="Quitar ingrediente">✕</button></div>`; }).join("");
  const aviso = S.insumos.length ? "" : '<p class="bad">Primero da de alta los ingredientes en el Almacén.</p>';
  return `<h2>Calcular beneficio</h2><form id="rec" class="card" data-tipo="${tipo}">
  <label>${tipo === "tapa" ? "Tapa" : "Comida"}<select id="rprod" data-tipo="${tipo}"><option value="">— Nuevo —</option>${lista.map((p) => `<option value="${p.id}" ${p.id === r.id ? "selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></label>
  ${campo("nombre", tipo === "tapa" ? "Nombre (ej. Tortilla)" : "Nombre (ej. Hamburguesa)", r.nombre)}
  ${selectorCategoria(r.categoria, r.categoriaNueva, tipo)}
  <label>Ingredientes y cantidad que lleva cada una</label>${aviso}<div>${filas}</div>
  <p><button type="button" data-a="masing">+ Ingrediente</button> <button type="button" data-a="ir" data-v="almacen">Dar de alta ingrediente</button></p>
  ${campo("venta", "Precio de venta (€)", r.venta, decimal)}
  ${bloqueAlergenos(r.alergenos, "alerg-" + tipo)}
  <div id="res">${resultadoReceta(r)}</div>
  <p><button class="p">${r.id ? "Guardar cambios" : "Guardar como nuevo"}</button> ${r.id ? '<button type="button" class="d" data-a="borrarrec">Borrar</button>' : ""}</p>
  <small>En mesas y cocina solo se ve el producto; los ingredientes salen en un desplegable y se descuentan del almacén al pedir. El cliente puede quitar un ingrediente al pedir.</small></form>${listaMargenes(tipo)}`;
}
function elegirRec(tipo, id) {
  const p = S.productos.find((x) => x.id === id);
  rec[tipo] = p ? { tipo, id, nombre: p.nombre, categoria: catDe(p), categoriaNueva: "", venta: (p.precio / 100).toFixed(2), filas: (p.receta?.length ? p.receta : [{ insumoId: "", cant: "" }]).map((r) => ({ insumoId: r.insumoId, cant: String(r.cant ?? "") })), alergenos: [...(p.alergenos || [])] } : recVacio(tipo);
  document.activeElement?.blur();
  pintar();
}
function guardarRec(tipo) {
  const r = rec[tipo], nombre = r.nombre.trim();
  const receta = r.filas.map((f) => ({ insumoId: f.insumoId, cant: num(f.cant) })).filter((x) => x.insumoId && x.cant > 0);
  if (!(nombre && r.venta !== "" && cent(r.venta) >= 0 && receta.length)) return toast("Pon nombre, precio y al menos un ingrediente con su cantidad");
  const categoria = normCat(r.categoriaNueva, tipo) || r.categoria || "Otros";
  guardar(setDoc(r.id ? doc(db, "productos", r.id) : nuevo("productos"), { nombre, tipo, categoria, precio: cent(r.venta), receta, alergenos: r.alergenos }));
  const nuevoP = !r.id;
  rec[tipo] = recVacio(tipo);
  document.activeElement?.blur(); pintar(); toast(nuevoP ? "Añadido a la carta" : "Cambios guardados");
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
    b.set(doc(db, "productos", id), { nombre, tipo: categoria === "Helados" ? "comida" : "bebida", categoria, precio, receta: [{ insumoId: id, cant: gasto }] });
  });
  guardar(b.commit());
}

function vCaja() {
  const ventas = S.movimientos.filter((m) => m.tipo === "venta"), cobros = S.movimientos.filter((m) => m.tipo === "cobroFiado");
  const suma = (l, k = "total") => l.reduce((s, m) => s + m[k], 0);
  const por = (met) => suma(S.movimientos.filter((m) => m.metodo === met));
  const fila = (t, v, clase = "") => `<div class="row"><span>${t}</span><b class="${clase}">${eur(v)}</b></div>`;
  const vendido = suma(ventas), coste = suma(ventas, "coste"), ganado = vendido - coste;
  // Detalle por producto. Las ventas antiguas no guardaban el coste de cada línea: en ellas solo se ve lo vendido.
  const det = {};
  ventas.forEach((m) => (m.lineas || []).forEach((l) => {
    const d = (det[l.nombre] ||= { cant: 0, venta: 0, coste: 0, sinCoste: false });
    d.cant += l.cant; d.venta += l.precio * l.cant;
    if (typeof l.coste === "number") d.coste += l.coste * l.cant; else d.sinCoste = true;
  }));
  const productos = Object.entries(det).sort((a, b) => b[1].venta - a[1].venta).map(([nombre, d]) => `<div class="card row"><span>${d.cant} × ${esc(nombre)}<small>Vendido ${eur(d.venta)}${d.sinCoste ? "" : ` · me cuesta ${eur(d.coste)}`}</small></span>${d.sinCoste ? "" : `<b class="${d.venta - d.coste >= 0 ? "good" : "bad"}">${eur(d.venta - d.coste)}</b>`}</div>`).join("");
  return `<label>Día<input type="date" id="dia" value="${dia}"></label>
  <div class="card"><h2>Ganancia del día</h2>${fila("Vendido", vendido)}${fila("Lo que me cuesta lo vendido", coste)}${fila("<b>Saco ganado</b>", ganado, ganado >= 0 ? "good" : "bad")}<small>Ganado = vendido − coste de los ingredientes. Incluye lo dejado a deber. Si un artículo no tiene el coste puesto, cuenta como 0 €.</small></div>
  <div class="card">${fila("Efectivo", por("efectivo"))}${fila("Tarjeta", por("tarjeta"))}${fila("Bizum", por("bizum"))}${fila("Dejado a deber", por("fiado"))}<small>Incluye ${eur(suma(cobros))} de fiados cobrados.</small></div>
  ${productos ? `<h2>Por producto</h2>${productos}` : ""}
  <p><button class="d" data-a="reset">Poner los datos a cero</button></p>`;
}

/* ---------- Acciones ---------- */
function abrirCuenta(nombre, mesa) {
  const ref = nuevo("cuentas");
  cuentaId = ref.id; borrador = {}; sinSel = {};
  guardar(setDoc(ref, { nombre, mesa, estado: "abierta", total: 0, creada: Date.now() }));
  pintar();
}
function enviarPedido(c) {
  const lineas = Object.entries(borrador).filter(([, n]) => n > 0).map(([k, cant]) => {
    const { id, sin } = partirClave(k);
    const p = S.productos.find((x) => x.id === id);
    if (!p) return null;
    const linea = { productoId: id, nombre: p.nombre, cant, precio: p.precio, coste: costeProd(p, sin), consumo: (p.receta || []).filter((r) => !sin.includes(r.insumoId)).map((r) => ({ insumoId: r.insumoId, cant: r.cant * cant })) };
    // Ingredientes que el cliente no quiere: salen en el pedido ("sin lechuga") y no se descuentan del almacén.
    if (sin.length) linea.sin = sin.map((x) => S.insumos.find((i) => i.id === x)?.nombre).filter(Boolean);
    return linea;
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
  borrador = {}; sinSel = {}; guardar(b.commit()); pintar(); toast("Pedido apuntado");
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
function editarInsumo(i) {
  formulario(i ? "Editar artículo" : "Nuevo artículo", campo("nombre", "Nombre (ej. Barril, Lata cola, Pan)", i?.nombre) + campo("unidad", "Unidad (ud, ml, g)", i?.unidad || "ud") + (i ? "" : campo("stock", "Cantidad actual", "0", decimal)) + campo("coste", "Coste por unidad (€). En ml o g puede ser 0,004", i ? +(i.coste / 100).toFixed(5) : "", decimal) + campo("minimo", "Avisar cuando queden", i?.minimo ?? "0", decimal) + (i && !enUso(i.id) ? '<button type="button" id="quitar" class="d">Borrar artículo</button>' : ""), (v) => {
    const datos = { nombre: v.nombre.trim(), unidad: v.unidad.trim(), coste: num(v.coste) * 100, minimo: num(v.minimo) };
    if (!i) datos.stock = num(v.stock);
    guardar(setDoc(i ? doc(db, "insumos", i.id) : nuevo("insumos"), datos, { merge: true }));
  });
  const quitar = $("#quitar");
  if (quitar) quitar.onclick = () => { if (confirm(`¿Borrar ${i.nombre} del almacén?`)) { guardar(deleteDoc(doc(db, "insumos", i.id))); $("#dlg").close(); } };
}
// Sala marca un artículo para comprar: solo se apunta en la lista de Compras (gestión). No cambia el stock.
function pedirCompra(i) {
  if (!i) return;
  guardar(setDoc(doc(db, "compras", i.id), { nombre: i.nombre, unidad: i.unidad, creado: Date.now() }));
  toast(`${i.nombre}: apuntado en Compras`);
}
function vCompras() {
  const l = [...S.compras].sort((a, b) => a.creado - b.creado);
  return "<h2>Por comprar</h2>" + (l.map((c) => { const i = S.insumos.find((x) => x.id === c.id); return `<div class="card row"><span>${esc(c.nombre)}<small>${i ? `Quedan ${cantidad(i)}` : "Artículo borrado del almacén"}</small></span>${i ? `<button class="p" data-a="compra" data-id="${esc(c.id)}">Registrar compra</button>` : ""}<button class="d" data-a="quitarcompra" data-id="${esc(c.id)}">Quitar</button></div>`; }).join("") || "<p>No hay nada por comprar.</p>") + "<small>Registrar compra suma lo comprado al stock y lo quita de la lista. Quitar solo lo quita de la lista.</small>";
}
function compra(i) {
  formulario(`Compra: ${i.nombre}`, campo("cant", `Cantidad comprada (${esc(i.unidad)})`, "", decimal) + campo("pagado", "Total pagado (€)", "", decimal), (v) => {
    const cant = num(v.cant), pagado = num(v.pagado) * 100;
    if (!(cant > 0)) { toast("Cantidad no válida"); return false; }
    const antes = Math.max(0, i.stock);
    // Coste medio ponderado entre lo que quedaba y lo nuevo.
    const b = writeBatch(db);
    b.set(doc(db, "insumos", i.id), { stock: increment(cant), coste: (antes * i.coste + pagado) / (antes + cant) }, { merge: true });
    b.delete(doc(db, "compras", i.id));
    guardar(b.commit());
  });
}
// Para bebidas con varios ingredientes (caña, copa, cóctel…). Comidas y tapas se montan en su propia pantalla.
function editarProducto(p, tipo = p ? tipoDe(p) : "bebida") {
  if (!S.insumos.length) return toast("Primero añade un artículo en Almacén");
  const filaReceta = (r = {}) => `<div class="row receta"><span><select><option value="">— artículo —</option>${S.insumos.map((i) => `<option value="${i.id}" ${i.id === r.insumoId ? "selected" : ""}>${esc(i.nombre)} (${esc(i.unidad)})</option>`).join("")}</select></span><input placeholder="Cantidad" value="${r.cant ?? ""}" ${decimal} style="width:110px"></div>`;
  formulario(p ? "Editar producto" : "Nueva bebida", campo("nombre", "Nombre", p?.nombre) + selectorCategoria(p ? catDe(p) : "Otros", "", tipo) + campo("precio", "Precio de venta (€)", p ? (p.precio / 100).toFixed(2) : "", decimal) + `<label>Ingredientes: lo que gasta cada unidad vendida</label><div id="receta">${(p?.receta?.length ? p.receta : [{}]).map(filaReceta).join("")}</div><button type="button" id="ing">+ Ingrediente</button> ` + (p ? '<button type="button" id="borrar" class="d">Borrar producto</button>' : "") + `<details><summary>Alérgenos (se ven en la carta de clientes)</summary>${ALERGENOS.map((a) => `<label class="check"><input type="checkbox" value="${a}" ${p?.alergenos?.includes(a) ? "checked" : ""}> ${a}</label>`).join("")}</details>`, (v, form) => {
    const receta = [...form.querySelectorAll(".receta")].map((f) => ({ insumoId: f.querySelector("select").value, cant: num(f.querySelector("input").value) })).filter((r) => r.insumoId && r.cant > 0);
    guardar(setDoc(p ? doc(db, "productos", p.id) : nuevo("productos"), { nombre: v.nombre.trim(), tipo, categoria: normCat(v.categoriaNueva, tipo) || v.categoria, precio: cent(v.precio), receta, alergenos: [...form.querySelectorAll(".check input:checked")].map((x) => x.value) }));
  });
  $("#ing").onclick = () => $("#receta").insertAdjacentHTML("beforeend", filaReceta());
  if (p) $("#borrar").onclick = () => borrarProducto(p);
}

// Al borrar un producto se retiran los artículos que ya no usa ningún otro.
function borrarProducto(p) {
  if (!p) return;
  if (!confirm(`¿Borrar ${p.nombre} de la carta?`)) return;
  const b = writeBatch(db);
  b.delete(doc(db, "productos", p.id));
  S.insumos.filter((i) => p.receta?.some((r) => r.insumoId === i.id) && !enUso(i.id, p.id)).forEach((i) => {
    const ref = doc(db, "insumos", i.id);
    if (i.stock <= 0 || confirm(`Quedan ${+i.stock.toFixed(2)} ${i.unidad} de ${i.nombre} en el almacén.\n\nAceptar: borrarlo también.\nCancelar: conservarlo sin avisos.`)) b.delete(ref);
    else b.update(ref, { retirado: true });
  });
  if (calc.id === p.id) calc = calcVacio();
  Object.keys(rec).forEach((t) => { if (rec[t].id === p.id) rec[t] = recVacio(t); });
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
        const cols = ["movimientos", "pedidos", "cuentas", "fiados", ...(que === "todo" ? ["productos", "insumos", "compras"] : [])];
        const refs = (await Promise.all(cols.map((c) => getDocsFromServer(collection(db, c))))).flatMap((s) => s.docs.map((d) => d.ref));
        for (let i = 0; i < refs.length; i += 400) {
          const b = writeBatch(db);
          refs.slice(i, i + 400).forEach((r) => b.delete(r));
          await b.commit();
        }
        borrador = {}; sinSel = {}; desplegados.clear(); $("#dlg").close(); toast("Datos a cero");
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
  const t = e.target, f = t.closest("#calc, #rec");
  if (!f || !t.name) return;
  if (f.id === "calc") {
    if (t.name === "alerg") calc.alergenos = marcar(calc.alergenos, t); else calc[t.name] = t.value;
    $("#res").innerHTML = resultado();
  } else {
    const r = rec[f.dataset.tipo];
    if (t.name === "alerg") r.alergenos = marcar(r.alergenos, t);
    else if (t.name === "ing" || t.name === "cant") r.filas[+t.dataset.k][t.name === "ing" ? "insumoId" : "cant"] = t.value;
    else r[t.name] = t.value;
    $("#res").innerHTML = resultadoReceta(r);
  }
};
$("#main").addEventListener("submit", (e) => {
  if (e.target.id === "calc") { e.preventDefault(); guardarCalc(); }
  if (e.target.id === "rec") { e.preventDefault(); guardarRec(e.target.dataset.tipo); }
});
$("#main").onchange = (e) => {
  const t = e.target;
  if (t.id === "cprod") elegirCalc(t.value);
  if (t.id === "rprod") elegirRec(t.dataset.tipo, t.value);
  if (t.id === "dia" && t.value) verDia(t.value);
  // Ingredientes que el cliente no quiere en esta comida (se aplican al pulsar "+ Añadir").
  if (t.dataset.sin) { const s = new Set(sinSel[t.dataset.sin] || []); t.checked ? s.delete(t.value) : s.add(t.value); sinSel[t.dataset.sin] = [...s]; pintar(); }
  // Al elegir un ingrediente se repinta para que la cantidad muestre su unidad.
  if (t.name === "ing" && t.closest("#rec")) { document.activeElement?.blur(); pintar(); }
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
    abrir: () => { cuentaId = id; borrador = {}; sinSel = {}; pintar(); },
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
    nuevabebida: () => editarProducto(null, "bebida"),
    editar: () => { const p = por(S.productos); if (!p) return; if (tipoDe(p) === "bebida") { if (esSencillo(p)) { elegirCalc(p.id); scrollTo(0, 0); } else editarProducto(p); } else { elegirRec(tipoDe(p), p.id); scrollTo(0, 0); } },
    borrar: () => borrarProducto(por(S.productos)),
    borrarrec: () => borrarProducto(S.productos.find((x) => x.id === rec[tipoVista()].id)),
    masing: () => { rec[tipoVista()].filas.push({ insumoId: "", cant: "" }); pintar(); },
    quitaring: () => { const f = rec[tipoVista()].filas; f.splice(+b.dataset.k, 1); if (!f.length) f.push({ insumoId: "", cant: "" }); pintar(); },
    ir: () => ir(b.dataset.v),
    agregar: () => agregar(por(S.productos)),
    irtipo: () => document.getElementById(`tipo-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    ejemplos,
    sonido: () => { sonar(); setTimeout(pintar, 400); },
    ircat: () => document.getElementById(`cat-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    comprar: () => pedirCompra(por(S.insumos)),
    comprarprod: () => comprarProducto(por(S.productos)),
    quitarcompra: () => guardar(deleteDoc(doc(db, "compras", id))),
    reset: ponerACero,
  };
  acciones[a]?.();
};
function sumar(boton, d) {
  const k = boton.dataset.k, { id, sin } = partirClave(k);
  const p = S.productos.find((x) => x.id === id);
  if (!p) return;
  if (d > 0 && disponibles(p, usoBorrador(), sin) < 1) return toast(`No queda más ${p.nombre}`);
  borrador[k] = Math.max(0, (borrador[k] || 0) + d);
  if (!borrador[k]) delete borrador[k];
  const y = scrollY; pintar(); scrollTo(0, y);
}
// Añade una comida con los ingredientes que no se quieren (desmarcados) ya aplicados.
function agregar(p) {
  if (!p) return;
  const sin = (sinSel[p.id] || []).filter((x) => p.receta.some((r) => r.insumoId === x));
  if (sin.length >= p.receta.length) return toast("Deja al menos un ingrediente");
  if (disponibles(p, usoBorrador(), sin) < 1) return toast(`No queda más ${p.nombre}`);
  const k = claveLinea(p.id, sin);
  borrador[k] = (borrador[k] || 0) + 1;
  delete sinSel[p.id];
  const y = scrollY; pintar(); scrollTo(0, y);
}

const red = () => ($("#net").textContent = navigator.onLine ? "" : "Sin conexión");
addEventListener("online", red); addEventListener("offline", red); red();
setInterval(() => { if (!$("#dlg").open && vista !== "caja") pintar(); }, 30000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
