const API_BASE_URL = import.meta.env.VITE_API_URL;

// Jornada que deben mostrar los selectores al entrar:
// - ingresar: la próxima abierta
// - ver: la que se está jugando (hasta un día después de su último partido) o, si no hay, la próxima abierta
export async function obtenerJornadaActual(competencia) {
  try {
    const res = await fetch(`${API_BASE_URL}/api/espn/${competencia}/jornada-actual`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { ingresar, ver } = await res.json();
    return { ingresar: ingresar ?? 1, ver: ver ?? 1 };
  } catch (error) {
    console.error('Error obteniendo la jornada actual:', error);
    return { ingresar: 1, ver: 1 };
  }
}
