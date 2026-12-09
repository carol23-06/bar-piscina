// Carta inicial: comidas y tapas con sus ingredientes. Se carga con un botón en Gestión > Comidas / Tapas
// y solo añade lo que falte (nunca pisa precios ni cantidades que ya hayas cambiado).
// OJO: los precios de paquete, cantidades por plato y precios de venta son ESTIMACIONES para empezar.
// Se corrigen desde la app: Almacén > Editar (paquete) y Comidas / Tapas (cantidades y precio de venta).

// [id, nombre, unidad en la que se gasta, unidades por paquete, precio del paquete (€), alérgenos]
export const INSUMOS_INICIALES = [
  // Hamburguesas (y lo que comparten con bocadillos y raciones)
  ["i-pan-hamburguesa", "Pan de hamburguesa", "ud", 12, 4.2, ["Gluten", "Sésamo"]],
  ["i-carne-ternera", "Carne picada de ternera", "g", 1000, 11, []],
  ["i-carne-pollo", "Carne picada de pollo", "g", 1000, 8, []],
  ["i-bacon", "Bacon en lonchas", "g", 1000, 11, []],
  ["i-queso-lonchas", "Queso en lonchas", "ud", 100, 12, ["Lácteos"]],
  ["i-lechuga", "Lechuga", "g", 3000, 6.6, []],
  ["i-tomate", "Tomate", "g", 5000, 10, []],
  ["i-cebolla", "Cebolla", "g", 5000, 6, []],
  ["i-huevo", "Huevo", "ud", 60, 10.8, ["Huevo"]],
  ["i-mayonesa", "Mayonesa", "g", 2000, 8, ["Huevo"]],
  ["i-ketchup", "Kétchup", "g", 1000, 3, []],
  // Bocadillos y sándwiches
  ["i-pan-bocadillo", "Pan de bocadillo", "ud", 20, 12, ["Gluten"]],
  ["i-pan-molde", "Pan de molde (rebanada)", "ud", 40, 4, ["Gluten"]],
  ["i-lomo", "Lomo de cerdo", "g", 2000, 18, []],
  ["i-panceta", "Panceta", "g", 2000, 17, []],
  ["i-jamon-serrano", "Jamón serrano", "g", 1000, 16, []],
  ["i-pechuga", "Pechuga de pollo", "g", 2000, 15, []],
  ["i-jamon-cocido", "Jamón cocido", "g", 1000, 9, []],
  ["i-esparragos", "Espárragos blancos", "g", 1000, 9, ["Sulfitos"]],
  // Tostas
  ["i-pan-tosta", "Pan para tostas", "ud", 24, 7.2, ["Gluten"]],
  ["i-solomillo", "Solomillo de cerdo", "g", 1000, 9.5, []],
  ["i-queso-cabra", "Queso de cabra", "g", 1000, 14, ["Lácteos"]],
  ["i-cebolla-caramelizada", "Cebolla caramelizada", "g", 1000, 6, []],
  ["i-gulas", "Gulas", "g", 1000, 14, ["Pescado", "Huevo", "Gluten"]],
  ["i-alioli", "Alioli", "g", 1000, 5, ["Huevo"]],
  // Raciones
  ["i-oreja", "Oreja de cerdo cocida", "g", 2000, 18, []],
  ["i-chopitos", "Chopitos", "g", 2000, 22, ["Moluscos", "Gluten"]],
  ["i-calamares", "Calamares a la romana", "g", 2000, 18, ["Moluscos", "Gluten", "Huevo"]],
  ["i-croquetas", "Croquetas", "ud", 60, 14.4, ["Gluten", "Lácteos", "Huevo"]],
  ["i-patatas", "Patatas", "g", 10000, 8, []],
  ["i-salsa-brava", "Salsa brava", "g", 1000, 4, ["Gluten"]],
  ["i-sepia", "Sepia", "g", 2000, 24, ["Moluscos"]],
  ["i-alitas", "Alitas de pollo", "g", 2000, 9, []],
  ["i-fingers", "Fingers de pollo", "g", 2000, 16, ["Gluten", "Huevo"]],
  ["i-atun", "Atún en lata", "g", 1000, 14, ["Pescado"]],
  ["i-aceitunas", "Aceitunas", "g", 1000, 4.5, []],
  ["i-carne-moruna", "Carne adobada para pinchos morunos", "g", 2000, 16, []],
  ["i-aceite", "Aceite de oliva", "ml", 5000, 28, []],
  // Tapas
  ["i-empanadillas", "Empanadillas de atún", "ud", 48, 14.4, ["Gluten", "Pescado", "Huevo"]],
  ["i-ensaladilla", "Ensaladilla rusa", "g", 2000, 12, ["Huevo", "Pescado"]],
  ["i-queso-manchego", "Queso manchego curado", "g", 1000, 15, ["Lácteos"]],
  ["i-boquerones", "Boquerones en vinagre", "g", 1000, 12, ["Pescado", "Sulfitos"]],
  ["i-chorizo", "Chorizo", "g", 1000, 9, []],
];

// [id, nombre, tipo, categoría, precio de venta (€), [[ingrediente, cantidad por unidad vendida], ...]]
export const PRODUCTOS_INICIALES = [
  // Raciones
  ["p-oreja", "Oreja", "comida", "Raciones", 7, [["i-oreja", 200], ["i-aceite", 10]]],
  ["p-chopitos", "Chopitos", "comida", "Raciones", 9, [["i-chopitos", 200], ["i-aceite", 40]]],
  ["p-calamares", "Calamares", "comida", "Raciones", 9, [["i-calamares", 200], ["i-aceite", 40]]],
  ["p-croquetas", "Croquetas", "comida", "Raciones", 7, [["i-croquetas", 8], ["i-aceite", 30]]],
  ["p-patatas-bravas", "Patatas bravas", "comida", "Raciones", 5, [["i-patatas", 300], ["i-salsa-brava", 60], ["i-aceite", 40]]],
  ["p-huevos-rotos", "Huevos rotos", "comida", "Raciones", 8, [["i-huevo", 3], ["i-patatas", 300], ["i-jamon-serrano", 50], ["i-aceite", 50]]],
  ["p-sepia", "Sepia", "comida", "Raciones", 11, [["i-sepia", 250], ["i-aceite", 20], ["i-alioli", 30]]],
  ["p-alitas", "Alitas", "comida", "Raciones", 7.5, [["i-alitas", 400], ["i-aceite", 40]]],
  ["p-fingers", "Fingers", "comida", "Raciones", 8, [["i-fingers", 250], ["i-aceite", 30], ["i-mayonesa", 30]]],
  ["p-ensalada-mixta", "Ensalada mixta", "comida", "Raciones", 6.5, [["i-lechuga", 150], ["i-tomate", 150], ["i-cebolla", 30], ["i-atun", 60], ["i-huevo", 1], ["i-aceitunas", 30], ["i-aceite", 15]]],
  ["p-pinchos-morunos", "Pinchos morunos", "comida", "Raciones", 8, [["i-carne-moruna", 250]]],
  // Bocadillos y sándwiches
  ["p-bocata-lomo", "Bocadillo de lomo", "comida", "Bocadillos y sándwiches", 4.5, [["i-pan-bocadillo", 1], ["i-lomo", 120], ["i-queso-lonchas", 1], ["i-aceite", 5]]],
  ["p-bocata-bacon", "Bocadillo de bacon", "comida", "Bocadillos y sándwiches", 4, [["i-pan-bocadillo", 1], ["i-bacon", 80], ["i-queso-lonchas", 1], ["i-aceite", 5]]],
  ["p-bocata-pechuga", "Bocadillo de pechuga de pollo", "comida", "Bocadillos y sándwiches", 4.5, [["i-pan-bocadillo", 1], ["i-pechuga", 120], ["i-lechuga", 20], ["i-tomate", 30], ["i-mayonesa", 15], ["i-aceite", 5]]],
  ["p-bocata-panceta", "Bocadillo de panceta", "comida", "Bocadillos y sándwiches", 4.5, [["i-pan-bocadillo", 1], ["i-panceta", 120], ["i-aceite", 5]]],
  ["p-bocata-jamon", "Bocadillo de jamón", "comida", "Bocadillos y sándwiches", 4.5, [["i-pan-bocadillo", 1], ["i-jamon-serrano", 60], ["i-tomate", 40], ["i-aceite", 10]]],
  ["p-sandwich-vegetal", "Sándwich vegetal", "comida", "Bocadillos y sándwiches", 3.5, [["i-pan-molde", 2], ["i-lechuga", 30], ["i-tomate", 40], ["i-esparragos", 40], ["i-huevo", 1], ["i-mayonesa", 20]]],
  ["p-sandwich-mixto", "Sándwich mixto", "comida", "Bocadillos y sándwiches", 3, [["i-pan-molde", 2], ["i-jamon-cocido", 40], ["i-queso-lonchas", 2]]],
  ["p-sandwich-mixto-huevo", "Sándwich mixto con huevo", "comida", "Bocadillos y sándwiches", 3.5, [["i-pan-molde", 2], ["i-jamon-cocido", 40], ["i-queso-lonchas", 2], ["i-huevo", 1]]],
  // Hamburguesas (pollo y ternera van separadas para poder pedir cada una)
  ["p-hamb-normal-ternera", "Hamburguesa normal de ternera", "comida", "Hamburguesas", 5.5, [["i-pan-hamburguesa", 1], ["i-carne-ternera", 150], ["i-lechuga", 15], ["i-tomate", 30], ["i-cebolla", 15], ["i-ketchup", 15], ["i-mayonesa", 15]]],
  ["p-hamb-normal-pollo", "Hamburguesa normal de pollo", "comida", "Hamburguesas", 5.5, [["i-pan-hamburguesa", 1], ["i-carne-pollo", 150], ["i-lechuga", 15], ["i-tomate", 30], ["i-cebolla", 15], ["i-ketchup", 15], ["i-mayonesa", 15]]],
  ["p-hamb-especial-ternera", "Hamburguesa premium de ternera", "comida", "Hamburguesas", 7.5, [["i-pan-hamburguesa", 1], ["i-carne-ternera", 180], ["i-queso-lonchas", 1], ["i-bacon", 40], ["i-huevo", 1], ["i-lechuga", 15], ["i-tomate", 30], ["i-cebolla", 15], ["i-mayonesa", 20]]],
  ["p-hamb-especial-pollo", "Hamburguesa premium de pollo", "comida", "Hamburguesas", 7.5, [["i-pan-hamburguesa", 1], ["i-carne-pollo", 180], ["i-queso-lonchas", 1], ["i-bacon", 40], ["i-huevo", 1], ["i-lechuga", 15], ["i-tomate", 30], ["i-cebolla", 15], ["i-mayonesa", 20]]],
  // Tostas
  ["p-tosta-solomillo", "Tosta de solomillo, queso de cabra y cebolla caramelizada", "comida", "Tostas", 4, [["i-pan-tosta", 1], ["i-solomillo", 60], ["i-queso-cabra", 30], ["i-cebolla-caramelizada", 30]]],
  ["p-tosta-gulas", "Tosta de gulas con alioli", "comida", "Tostas", 3.5, [["i-pan-tosta", 1], ["i-gulas", 50], ["i-alioli", 20]]],
  // Tapas (solo se puede cambiar el precio)
  ["p-t-empanadilla", "Empanadilla de atún", "tapa", "Tapas calientes", 2, [["i-empanadillas", 2]]],
  ["p-t-alitas", "Alitas de pollo (tapa)", "tapa", "Tapas calientes", 3, [["i-alitas", 200], ["i-aceite", 20]]],
  ["p-t-bravas", "Patatas bravas (tapa)", "tapa", "Tapas calientes", 2.5, [["i-patatas", 200], ["i-salsa-brava", 40], ["i-aceite", 30]]],
  ["p-t-tortilla", "Tortilla de patatas", "tapa", "Tapas calientes", 2, [["i-patatas", 120], ["i-huevo", 1], ["i-cebolla", 20], ["i-aceite", 15]]],
  ["p-t-montadito", "Montadito de lomo", "tapa", "Tapas calientes", 2.5, [["i-pan-tosta", 1], ["i-lomo", 50]]],
  ["p-t-chorizo", "Chorizo frito", "tapa", "Tapas calientes", 2.5, [["i-chorizo", 80]]],
  ["p-t-ensaladilla", "Ensaladilla rusa", "tapa", "Tapas frías", 2.5, [["i-ensaladilla", 120]]],
  ["p-t-aceitunas", "Aceitunas aliñadas", "tapa", "Tapas frías", 1.5, [["i-aceitunas", 60]]],
  ["p-t-manchego", "Queso manchego", "tapa", "Tapas frías", 2.5, [["i-queso-manchego", 50]]],
  ["p-t-boquerones", "Boquerones en vinagre", "tapa", "Tapas frías", 2.5, [["i-boquerones", 60]]],
];
