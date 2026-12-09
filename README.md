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
- **Sala**: Mesas (apuntar pedidos y cobrar), Carta (Bebidas, Comidas y Tapas con sus categorías; cada producto con varios ingredientes lleva un desplegable *Ingredientes*, y *Comprar* apunta en la lista de Compras los ingredientes que gasta) y Fiados. Al hacer un pedido, en las comidas y tapas se pueden **desmarcar los ingredientes** que el cliente no quiere: en el pedido y en cocina sale "sin lechuga" y ese ingrediente no se descuenta del almacén. Los avisos de arriba son **por ingrediente** (rojo: ya no queda carne; naranja: queda poco pan), no por producto, y se ven en Mesas, en cada cuenta y en Pendientes de cocina.
- **Gestión** (abre en Bebidas): **Bebidas** (calcular beneficio y añadir bebidas con el paquete del distribuidor; *+ Bebida con ingredientes* para caña, copas, cócteles), **Comidas** y **Tapas** (se montan con ingredientes del almacén: pan, carne, lechuga… con la cantidad de cada uno; calcula coste, beneficio y margen), **Almacén** (ingredientes y artículos: stock, coste, límite de aviso y *Registrar compra*), Compras (lo que sala ha marcado para comprar; *Registrar compra* suma al stock y lo quita de la lista), Caja (por día) y Fiados. Los alérgenos de cada producto se marcan también aquí. Sin contraseña para entrar; solo *Poner los datos a cero* la pide.

## 4. En el móvil y la tablet
Abre la dirección en Chrome > menú > **Instalar aplicación** o **Añadir a pantalla de inicio**.

## 5. Primer uso (con la cuenta de sala)
1. **Almacén** (gestión): da de alta lo que compras. Ejemplos: barril de 30 L = 30000 ml; café en g; latas en ud; pan en ud; carne en g.
2. **Bebidas / Comidas / Tapas** (gestión): precio y qué gasta cada venta (caña = 200 ml de barril; hamburguesa = 1 pan + 150 g de carne + 20 g de lechuga…).
3. **Mesas** (sala): ajusta el número de mesas.

Los avisos de stock bajo se ven en Mesas, en las cuentas y en cocina (Stock y avisos); el límite de cada artículo se cambia en Gestión > Almacén > Editar.

## A tener en cuenta
- El margen es precio menos coste de ingredientes: no descuenta IVA, mermas (espuma, roturas) ni gastos fijos.
- La app no emite tickets ni facturas y no sustituye a un TPV o programa de facturación.
- Sin cobertura se puede seguir apuntando y se sincroniza al volver. Los cambios del otro no llegan hasta entonces.
- Si los dos tocáis la misma cuenta a la vez, el servidor puede rechazar una operación: revisad la cuenta y repetidla.
- La carta de clientes (https://carol23-06.github.io/bar-piscina/carta.html) tiene pestañas Bebidas, Comidas y Tapas, y dentro cada categoría.
- Los productos antiguos sin tipo se clasifican solos por su categoría; al editarlos y guardarlos se les guarda el tipo.
- Si vas a usar Compras, publica de nuevo `firestore.rules` (se ha añadido la colección `compras`).
