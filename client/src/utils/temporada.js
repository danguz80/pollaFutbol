// Año de la temporada actual de los torneos (Libertadores, Sudamericana, Mundial, etc).
// Se calcula solo a partir del año calendario para no tener que actualizar
// manualmente cada etiqueta/valor cuando empieza una nueva temporada.
export const TEMPORADA_ACTUAL = new Date().getFullYear();
