import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL;
const isMobile = window.innerWidth <= 480;

const COMPETENCIAS_VERGONZOSA = [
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

const fotoUrl = (foto) => {
  if (!foto) return null;
  return foto.startsWith('/') ? foto : `/perfil/${foto}`;
};

const headerStyle = {
  background: '#444',
  color: '#aaa',
  fontWeight: 700,
  fontSize: isMobile ? '1.1em' : '1.3em',
  letterSpacing: 1,
  textAlign: 'center',
  borderRadius: 6,
  padding: isMobile ? 7 : 10,
  marginBottom: 0
};

function Avatar({ foto, nombre }) {
  const src = fotoUrl(foto);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={nombre}
      style={{
        width: isMobile ? '44px' : '60px',
        height: isMobile ? '44px' : '60px',
        borderRadius: '50%',
        objectFit: 'cover',
        marginRight: '8px',
        border: '2px solid #ddd',
        objectPosition: 'center 30%',
        filter: 'grayscale(100%)'
      }}
    />
  );
}

export default function RankingVergonzoso() {
  const navigate = useNavigate();
  const [sinTitulo, setSinTitulo] = useState([]);
  const [ultimosLugares, setUltimosLugares] = useState([]);
  const [disponible, setDisponible] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [homeConfig, setHomeConfig] = useState(null);

  useEffect(() => {
    async function cargarRanking() {
      try {
        setLoading(true);
        const response = await axios.get(`${API_URL}/api/ranking-unificado/vergonzosa`);
        setSinTitulo(response.data.sinTitulo || []);
        setUltimosLugares(response.data.ultimosLugares || []);
        setDisponible(response.data.disponible !== false);
        setError('');
      } catch (err) {
        console.error('Error cargando ranking de la vergüenza:', err);
        setError('No se pudo cargar el ranking de la vergüenza');
      } finally {
        setLoading(false);
      }
    }
    cargarRanking();
    axios.get(`${API_URL}/api/home-config`)
      .then(res => setHomeConfig(res.data))
      .catch(() => setHomeConfig({}));
  }, []);

  const sinResultados = sinTitulo.length === 0 && ultimosLugares.length === 0;

  const competenciasVisibles = COMPETENCIAS_VERGONZOSA
    .filter(c => !homeConfig || homeConfig[c.clave] !== false)
    .map(c => c.nombre);

  return (
    <div className="app-dark-shell">
    <div className="container mt-4 mb-5">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <button className="btn btn-outline-secondary" onClick={() => navigate('/')}>
          ← Volver al Home
        </button>
      </div>

      <h1 className="text-center mb-1" style={{ color: '#666' }}>Ranking de la Vergüenza</h1>
      <p className="text-center text-muted mb-4">
        Jugadores activos sin ningún título (jornada, acumulado ni fase de grupos) y últimos lugares del
        acumulado final, en {listaEnEspanol(competenciasVisibles)}
      </p>

      {loading ? (
        <div className="text-center my-5">
          <div className="spinner-border text-secondary" role="status" />
        </div>
      ) : error ? (
        <div className="alert alert-danger text-center">{error}</div>
      ) : !disponible ? (
        <p className="text-center text-muted" style={{ fontStyle: 'italic', marginTop: 20 }}>
          Este ranking se habilita recién en octubre, cuando ya se jugaron suficientes jornadas
          como para que el último lugar signifique algo. Vuelve más adelante en la temporada. 🙈
        </p>
      ) : sinResultados ? (
        <p className="text-center text-muted" style={{ fontStyle: 'italic', marginTop: 20 }}>
          ¡Todos los participantes activos han ganado al menos un título en alguna competencia! 🎉
        </p>
      ) : (
        <div style={{ maxWidth: 600, margin: '0 auto' }}>
          {sinTitulo.length > 0 && (
            <>
              <h4 className="mt-3 text-center" style={headerStyle}>Sin Ningún Título</h4>
              <table className="table table-bordered text-center">
                <thead>
                  <tr style={{ background: '#666', color: '#ddd', fontWeight: 'bold', fontSize: isMobile ? '1.13em' : '1.25em' }}>
                    <th>Participante</th>
                  </tr>
                </thead>
                <tbody>
                  {sinTitulo.map((jugador) => (
                    <tr key={jugador.id} style={{ background: '#f8f8f8' }}>
                      <td>
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Avatar foto={jugador.foto_perfil} nombre={jugador.nombre} />
                          {jugador.nombre}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {ultimosLugares.length > 0 && (
            <>
              <h4 className="mt-4 text-center" style={headerStyle}>Último Lugar del Acumulado, por Competencia</h4>
              <table className="table table-bordered text-center">
                <thead>
                  <tr style={{ background: '#666', color: '#ddd', fontWeight: 'bold', fontSize: isMobile ? '1.13em' : '1.25em' }}>
                    <th>Competencia</th>
                    <th>Jugador</th>
                    <th>Puntos</th>
                  </tr>
                </thead>
                <tbody>
                  {ultimosLugares.map((fila) => (
                    <tr key={`${fila.competencia}-${fila.id}`} style={{ background: '#f8f8f8' }}>
                      <td>{fila.competencia}</td>
                      <td>
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Avatar foto={fila.foto_perfil} nombre={fila.nombre} />
                          {fila.nombre}
                        </span>
                      </td>
                      <td style={{ fontWeight: 'bold', fontSize: isMobile ? '1.1em' : '1.2em', color: '#999' }}>
                        {fila.puntos}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
    </div>
  );
}
