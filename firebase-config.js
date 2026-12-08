// Pega aquí la configuración de TU proyecto:
// Consola de Firebase > Configuración del proyecto > Tus apps > Web
export const firebaseConfig = {
  apiKey: "AIzaSyAlnHh85KuYoRJXxTkn5sh8bsKrgyjG36I",
  authDomain: "bar-piscina.firebaseapp.com",
  projectId: "bar-piscina",
  appId: "1:153923275268:web:ba6300c10494e86eff4351"
};

// Quién es quién. Crea estas tres cuentas en Firebase > Authentication > Usuarios
// (los correos pueden ser inventados, p. ej. cocina@correo.com) y pon aquí los mismos, en minúsculas.
// Los mismos correos van en firestore.rules.
export const USUARIOS = {
  "cllandrescrespo@gmail.com": "cocina",   // tablet de la cocina
  "karol.llandrescrespo@gmail.com": "sala",       // móvil de quien atiende las mesas
  "carolina.llandrescrespo5@gmail.com": "gestion", // gestión: beneficio, caja y fiados
};
