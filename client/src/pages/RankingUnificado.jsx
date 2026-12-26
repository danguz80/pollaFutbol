import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Button from '../components/ui/Button';
import Card, { CardBody } from '../components/ui/Card';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import PageHeader from '../components/ui/PageHeader';

const API_URL = import.meta.env.VITE_API_URL;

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

  useEffect(() => {
    cargarRanking();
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

  return (
    <div className="app-dark-shell">
      <div className="max-w-5xl mx-auto px-4 py-6 pb-12">
        <Button variant="outline" size="sm" onClick={() => navigate('/')} className="mb-4">
          ← Volver al Home
        </Button>

        <PageHeader
          title="🏆 Ranking Unificado"
          subtitle="Suma de puntos de Torneo Nacional, Copa Libertadores, Copa Sudamericana y Mundial de Clubes"
        />

        <div className="flex justify-center mb-4">
          <div className="inline-flex rounded-lg border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setModo('total')}
              className={`px-4 py-2 text-sm font-semibold transition-colors ${modo === 'total' ? 'bg-accent-500 text-white' : 'bg-ink-850 text-slate-300 hover:bg-white/5'}`}
            >
              Por Puntaje Total
            </button>
            <button
              type="button"
              onClick={() => setModo('promedio')}
              className={`px-4 py-2 text-sm font-semibold transition-colors ${modo === 'promedio' ? 'bg-accent-500 text-white' : 'bg-ink-850 text-slate-300 hover:bg-white/5'}`}
            >
              Por Promedio
            </button>
          </div>
        </div>

        {modo === 'promedio' && (
          <p className="text-center text-slate-400 text-sm mb-4">
            Promedio = puntos totales ÷ cantidad de competencias en las que el jugador participa
            (quien juega una sola competencia divide entre 1, quien juega dos divide entre 2, y así).
          </p>
        )}

        {loading ? (
          <div className="text-center my-5">
            <div className="spinner-border text-light" role="status" />
          </div>
        ) : error ? (
          <div className="rounded-lg bg-lose-500/15 text-lose-500 border border-lose-500/30 text-center p-4">{error}</div>
        ) : ranking.length === 0 ? (
          <div className="rounded-lg bg-accent-500/10 text-slate-200 border border-accent-500/30 text-center p-4">
            Todavía no hay puntos registrados en ninguna competencia.
          </div>
        ) : (
          <>
            {/* Móvil: tarjetas apiladas */}
            <div className="md:hidden space-y-2">
              {rankingOrdenado.map((jugador, idx) => {
                const posicion = idx + 1;
                return (
                  <Card key={jugador.id} className={posicion <= 3 ? 'border-gold-500/40 bg-gold-500/5' : ''}>
                    <CardBody className="py-3">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-bold text-center" style={{ minWidth: 28 }}>
                          {medalla(posicion) || `#${posicion}`}
                        </span>
                        <Avatar nombre={jugador.nombre} foto={jugador.foto_perfil} size={32} />
                        <span className="font-bold flex-grow text-white">{jugador.nombre}</span>
                        <Badge variant={modo === 'total' ? 'accent' : 'neutral'}>{jugador.puntos_totales} pts</Badge>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span>🏆 Nacional: <strong className="text-slate-200">{jugador.puntos_nacional}</strong></span>
                        <span>🔴 Libertadores: <strong className="text-slate-200">{jugador.puntos_libertadores}</strong></span>
                        <span>🟢 Sudamericana: <strong className="text-slate-200">{jugador.puntos_sudamericana}</strong></span>
                        <span>🌍 Mundial: <strong className="text-slate-200">{jugador.puntos_mundial}</strong></span>
                        <span>Competencias: <strong className="text-slate-200">{jugador.competencias_jugadas}</strong></span>
                        <span>
                          Promedio: <strong className={modo === 'promedio' ? 'text-accent-400' : 'text-slate-200'}>{jugador.promedio.toFixed(2)}</strong>
                        </span>
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>

            {/* Escritorio: tabla */}
            <div className="hidden md:block overflow-x-auto rounded-xl2 border border-white/10">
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
                    <th className={`p-3 text-center ${modo === 'total' ? 'text-accent-400' : 'text-slate-400'}`}>Total</th>
                    <th className={`p-3 text-center ${modo === 'promedio' ? 'text-accent-400' : 'text-slate-400'}`}>Promedio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {rankingOrdenado.map((jugador, idx) => {
                    const posicion = idx + 1;
                    return (
                      <tr key={jugador.id} className={`${posicion <= 3 ? 'bg-gold-500/5' : ''} hover:bg-white/5 transition-colors`}>
                        <td className="p-3 text-center font-bold text-white">
                          {medalla(posicion) || posicion}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <Avatar nombre={jugador.nombre} foto={jugador.foto_perfil} size={32} />
                            <span className="font-bold text-white">{jugador.nombre}</span>
                          </div>
                        </td>
                        <td className="p-3 text-center text-slate-300">{jugador.puntos_nacional}</td>
                        <td className="p-3 text-center text-slate-300">{jugador.puntos_libertadores}</td>
                        <td className="p-3 text-center text-slate-300">{jugador.puntos_sudamericana}</td>
                        <td className="p-3 text-center text-slate-300">{jugador.puntos_mundial}</td>
                        <td className="p-3 text-center text-slate-400">{jugador.competencias_jugadas}</td>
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
