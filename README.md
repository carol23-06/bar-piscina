# Bar Piscina

Mesas y pedidos por tiempo de espera, cuentas, fiados, stock, márgenes y caja diaria.

## 1. Firebase
1. En https://console.firebase.google.com crea un proyecto (el plan gratuito Spark sirve para empezar).
2. **Authentication** > Método de acceso > activa **Correo/contraseña**. En **Usuarios**, crea tres cuentas: `cocina@correo.com`, `sala@correo.com` y `gestion@correo.com` (pueden ser correos inventados). Ponlas también en `USUARIOS` (`firebase-config.js`).
3. **Firestore Database** > Crear base de datos (modo producción, región europea).
4. En la pestaña **Reglas**, pega `firestore.rules`, cambia los tres correos y publica.
5. Configuración del proyecto > Tus apps > **Web** (`</>`). Copia los datos en `firebase-config.js`.

## 2. GitHub Pages
1. Crea un repositorio y sube todos los archivos a la raíz.
2. Settings > Pages > Deploy from a branch > `main` / `(root)`.
3. En Firebase > Authentication > Configuración > Dominios autorizados, añade `TU-USUARIO.github.io`.

Con GitHub gratuito el repositorio debe ser público para usar Pages. La configuración web de Firebase puede estar
a la vista: lo que protege los datos son las reglas. No subas contraseñas ni datos de clientes al repositorio.

## 3. Los tres dispositivos
Cada uno entra con su cuenta y solo ve lo suyo:
- **Cocina**: la pantalla principal es Pendientes (el más antiguo primero, con minutos de espera por mesa y botón *Servido*). Suena un aviso cuando llega un pedido nuevo (hay que tocar la pantalla una vez al abrir la app para activar el sonido, y la tablet debe tener la app abierta y el volumen puesto). Suena dos veces cuando llega un pedido nuevo y el número de pedidos pendientes sale en rojo en Pendientes (y un punto rojo en ☰). En el menú: Mesas (puede abrir cualquier mesa, apuntar pedidos y cobrar, igual que sala; solo sala cambia el número de mesas), Stock y avisos (con botón *Comprar* en cada artículo) y Fiados (solo lectura).
- **Sala**: Mesas (apuntar pedidos y cobrar), Carta y stock (productos por categorías con botón *Comprar*, que apunta en la lista de Compras de gestión los artículos que gasta el producto; los productos nuevos se dan de alta en Gestión > Beneficio; los artículos también tienen botón *Comprar*, límites de aviso; no muestra las existencias) y Fiados. Al hacer un pedido se ve cuánto queda de cada producto, no deja pedir más de lo que hay y avisa arriba en rojo de lo que está agotado y en naranja de lo que ya ha llegado al límite de aviso de compra.
- **Gestión** (abre en Beneficio): Beneficio (calcular y añadir productos, borrar uno concreto), Compras (lo que sala ha marcado para comprar; *Registrar compra* suma al stock y lo quita de la lista), Caja (por día: vendido, lo que cuesta lo vendido y lo ganado, también por producto) y Fiados. Sin contraseña para entrar; solo *Poner los datos a cero* la pide.

## 4. En el móvil y la tablet
Abre la dirección en Chrome > menú > **Instalar aplicación** o **Añadir a pantalla de inicio**.

## 5. Primer uso (con la cuenta de sala)
1. **Stock**: da de alta lo que compras. Ejemplos: barril de 30 L = 30000 ml; café en g; latas en ud.
2. **Productos**: precio y qué gasta cada venta (caña = 200 ml de barril).
3. **Mesas**: ajusta el número de mesas.

Los avisos de stock bajo se ven en cocina, en Stock y avisos; el límite de cada artículo se cambia en Carta y stock > Editar artículo.

## A tener en cuenta
- El margen es precio menos coste de ingredientes: no descuenta IVA, mermas (espuma, roturas) ni gastos fijos.
- La app no emite tickets ni facturas y no sustituye a un TPV o programa de facturación.
- Sin cobertura se puede seguir apuntando y se sincroniza al volver. Los cambios del otro no llegan hasta entonces.
- Si los dos tocáis la misma cuenta a la vez, el servidor puede rechazar una operación: revisad la cuenta y repetidla.
- https://carol23-06.github.io/bar-piscina/carta.html
