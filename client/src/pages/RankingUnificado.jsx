import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Button from '../components/ui/Button';
import Card, { CardBody } from '../components/ui/Card';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import PageHeader from '../components/ui/PageHeader';

const API_URL = import.meta.env.VITE_API_URL;

const COMPETENCIAS_UNIFICADO = [
  { clave: 'campeonato', nombre: 'Torneo Nacional' },
  { clave: 'libertadores', nombre: 'Copa Libertadores' },
  { clave: 'sudamericana', nombre: 'Copa Sudamericana' },
  { clave: 'mundial', nombre: 'Mundial de Clubes' },
];

function listaEnEspanol(nombres) {
  if (nombres.length === 0) return '';
  if (nombres.length === 1) return nombres[0];
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

const medalla = (posicion) => {
  if (posicion === 1) return '🥇';
  if (posicion === 2) return '🥈';
  if (posicion === 3) return '🥉';
  return null;
};

export default function RankingUnificado() {
  const navigate = useNavigate();
  const [ranking, setRanking] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modo, setModo] = useState('total'); // 'total' | 'promedio'
  const [homeConfig, setHomeConfig] = useState(null);

  useEffect(() => {
    cargarRanking();
    axios.get(`${API_URL}/api/home-config`)
      .then(res => setHomeConfig(res.data))
      .catch(() => setHomeConfig({}));
  }, []);

  const cargarRanking = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_URL}/api/ranking-unificado/actual`);
      setRanking(response.data.ranking || []);
      setError('');
    } catch (err) {
      console.error('Error cargando ranking unificado:', err);
      setError('No se pudo cargar el ranking unificado');
    } finally {
      setLoading(false);
    }
  };

  const rankingOrdenado = useMemo(() => {
    const copia = [...ranking];
    if (modo === 'promedio') {
      copia.sort((a, b) => b.promedio - a.promedio || b.puntos_totales - a.puntos_totales || a.nombre.localeCompare(b.nombre, 'es'));
    } else {
      copia.sort((a, b) => b.puntos_totales - a.puntos_totales || a.nombre.localeCompare(b.nombre, 'es'));
    }
    return copia;
  }, [ranking, modo]);

  const competenciasVisibles = COMPETENCIAS_UNIFICADO
    .filter(c => !homeConfig || homeConfig[c.clave] !== false)
    .map(c => c.nombre);

  return (
    <div className="app-dark-shell">
      <div className="max-w-5xl mx-auto px-4 py-6 pb-12">
        <Button variant="outline" size="sm" onClick={() => navigate('/')} className="mb-4">
          ← Volver al Home
        </Button>

        <PageHeader
          title="🏆 Ranking Unificado"
          subtitle={`Suma de puntos de ${listaEnEspanol(competenciasVisibles)}`}
        />

        <div className="flex justify-center mb-4">
          <div className="inline-flex rounded-lg border-2 border-ink-950 overflow-hidden shadow-cardSm">
            <button
              type="button"
              onClick={() => setModo('total')}
              className={`px-4 py-2 text-sm font-extrabold transition-colors ${modo === 'total' ? 'bg-accent-500 text-ink-950' : 'bg-white text-ink-950/60 hover:bg-ink-cream'}`}
            >
              Por Puntaje Total
            </button>
            <button
              type="button"
              onClick={() => setModo('promedio')}
              className={`px-4 py-2 text-sm font-extrabold transition-colors ${modo === 'promedio' ? 'bg-accent-500 text-ink-950' : 'bg-white text-ink-950/60 hover:bg-ink-cream'}`}
            >
              Por Promedio
            </button>
          </div>
        </div>

        {modo === 'promedio' && (
          <p className="text-center text-ink-950/60 text-sm mb-4 font-semibold">
            Promedio = puntos totales ÷ cantidad de competencias en las que el jugador participa
            (quien juega una sola competencia divide entre 1, quien juega dos divide entre 2, y así).
          </p>
        )}

        {loading ? (
          <div className="text-center my-5">
            <div className="spinner-border text-dark" role="status" />
          </div>
        ) : error ? (
          <div className="rounded-xl2 bg-lose-500/15 text-ink-950 border-2 border-ink-950 text-center p-4 font-bold">{error}</div>
        ) : ranking.length === 0 ? (
          <div className="rounded-xl2 bg-accent-500/15 text-ink-950 border-2 border-ink-950 text-center p-4 font-bold">
            Todavía no hay puntos registrados en ninguna competencia.
          </div>
        ) : (
          <>
            {/* Móvil: tarjetas apiladas */}
            <div className="md:hidden space-y-2">
              {rankingOrdenado.map((jugador, idx) => {
                const posicion = idx + 1;
                return (
                  <Card key={jugador.id} className={posicion <= 3 ? 'bg-accent-500/10' : ''}>
                    <CardBody className="py-3">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-bold text-center" style={{ minWidth: 28 }}>
                          {medalla(posicion) || `#${posicion}`}
                        </span>
                        <Avatar nombre={jugador.nombre} foto={jugador.foto_perfil} size={32} />
                        <span className="font-bold flex-grow text-ink-950">{jugador.nombre}</span>
                        <Badge variant={modo === 'total' ? 'accent' : 'neutral'}>{jugador.puntos_totales} pts</Badge>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-950/60">
                        <span>🏆 Nacional: <strong className="text-ink-950/80">{jugador.puntos_nacional}</strong></span>
                        <span>🔴 Libertadores: <strong className="text-ink-950/80">{jugador.puntos_libertadores}</strong></span>
                        <span>🟢 Sudamericana: <strong className="text-ink-950/80">{jugador.puntos_sudamericana}</strong></span>
                        <span>🌍 Mundial: <strong className="text-ink-950/80">{jugador.puntos_mundial}</strong></span>
                        <span>Competencias: <strong className="text-ink-950/80">{jugador.competencias_jugadas}</strong></span>
                        <span>
                          Promedio: <strong className={modo === 'promedio' ? 'text-accent-600' : 'text-ink-950/80'}>{jugador.promedio.toFixed(2)}</strong>
                        </span>
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>

            {/* Escritorio: tabla */}
            <div className="hidden md:block overflow-x-auto rounded-xl2 border-2 border-ink-950 shadow-card">
              <table className="w-full text-sm">
                <thead className="bg-ink-950 text-white">
                  <tr>
                    <th className="p-3 text-center w-16">#</th>
                    <th className="p-3 text-left">Jugador</th>
                    <th className="p-3 text-center">🏆 Nacional</th>
                    <th className="p-3 text-center">🔴 Libertadores</th>
                    <th className="p-3 text-center">🟢 Sudamericana</th>
                    <th className="p-3 text-center">🌍 Mundial</th>
                    <th className="p-3 text-center">Competencias</th>
                    <th className={`p-3 text-center ${modo === 'total' ? 'text-accent-500' : 'text-white/60'}`}>Total</th>
                    <th className={`p-3 text-center ${modo === 'promedio' ? 'text-accent-500' : 'text-white/60'}`}>Promedio</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-ink-950 bg-ink-paper">
                  {rankingOrdenado.map((jugador, idx) => {
                    const posicion = idx + 1;
                    return (
                      <tr key={jugador.id} className={`${posicion <= 3 ? 'bg-accent-500/10' : ''} hover:bg-black/5 transition-colors`}>
                        <td className="p-3 text-center font-bold text-ink-950">
                          {medalla(posicion) || posicion}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <Avatar nombre={jugador.nombre} foto={jugador.foto_perfil} size={32} />
                            <span className="font-bold text-ink-950">{jugador.nombre}</span>
                          </div>
                        </td>
                        <td className="p-3 text-center text-ink-950/70">{jugador.puntos_nacional}</td>
                        <td className="p-3 text-center text-ink-950/70">{jugador.puntos_libertadores}</td>
                        <td className="p-3 text-center text-ink-950/70">{jugador.puntos_sudamericana}</td>
                        <td className="p-3 text-center text-ink-950/70">{jugador.puntos_mundial}</td>
                        <td className="p-3 text-center text-ink-950/60">{jugador.competencias_jugadas}</td>
                        <td className="p-3 text-center">
                          <Badge variant={modo === 'total' ? 'accent' : 'neutral'}>{jugador.puntos_totales} pts</Badge>
                        </td>
                        <td className="p-3 text-center">
                          <Badge variant={modo === 'promedio' ? 'accent' : 'neutral'}>{jugador.promedio.toFixed(2)}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
