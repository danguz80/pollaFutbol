let cola = Promise.resolve();

// Los cálculos borran y vuelven a insertar filas: si el botón del admin y el proceso
// automático corrieran juntos, duplicarían puntos. Con esto se ejecutan en fila.
export function unoALaVez(calculo) {
  cola = cola.then(calculo, calculo);
  return cola;
}
