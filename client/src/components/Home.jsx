import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import CuentaRegresivaGlobal from "./CuentaRegresivaGlobal";
import CuentaRegresivaLibertadores from "./CuentaRegresivaLibertadores";
import CuentaRegresivaSudamericana from "./CuentaRegresivaSudamericana";
import CuentaRegresivaMundial from "./CuentaRegresivaMundial";
import CuentaRegresivaCopaGinoPerez from "./CuentaRegresivaCopaGinoPerez";
import HeroSection from "./HeroSection";
import Button from "./ui/Button";
import Card, { CardBody } from "./ui/Card";
import Avatar from "./ui/Avatar";
import Badge from "./ui/Badge";

const API_BASE_URL = import.meta.env.VITE_API_URL;

const ACCESOS = [
  { to: "/campeonato", label: "Campeonato Nacional", emoji: "🏆", variant: "primary", clave: "campeonato" },
  { to: "/libertadores", label: "Copa Libertadores", emoji: "🔴", variant: "danger", clave: "libertadores" },
  { to: "/sudamericana", label: "Copa Sudamericana", emoji: "🟢", variant: "success", clave: "sudamericana" },
  { to: "/mundial", label: "Mundial", emoji: "🌍", variant: "outline", clave: "mundial" },
  { to: "/ranking-unificado", label: "Ranking Unificado", emoji: "🏅", variant: "gold", clave: "ranking_unificado" },
  { to: "/ranking-vergonzoso", label: "Ranking de la Vergüenza", emoji: "🙈", variant: "outline", clave: "ranking_vergonzoso" },
];

export default function Home() {
    const navigate = useNavigate();
    const [rankingCampeonato, setRankingCampeonato] = useState([]);
    const [rankingLibertadores, setRankingLibertadores] = useState([]);
    const [rankingSudamericana, setRankingSudamericana] = useState([]);
    const [rankingMundial, setRankingMundial] = useState([]);
    const [fotoPerfilMap, setFotoPerfilMap] = useState({});
    const [usuarios, setUsuarios] = useState([]);
    const [mostrarAdmin, setMostrarAdmin] = useState(false);
    const [usuarioEditando, setUsuarioEditando] = useState(null);
    const [formNuevo, setFormNuevo] = useState({ nombre: '', email: '', password: '', rol: 'jugador' });
    const [modoEdicionMasiva, setModoEdicionMasiva] = useState(false);
    const [usuariosEditandoMasivo, setUsuariosEditandoMasivo] = useState([]);
    const [homeConfig, setHomeConfig] = useState(null);

    // Chequeo rápido si hay usuario logueado en localStorage
    const getUsuario = () => {
        try {
            return JSON.parse(localStorage.getItem("usuario"));
        } catch {
            return null;
        }
    };

    const usuario = getUsuario();
    const esAdmin = usuario && usuario.rol === 'admin';

    useEffect(() => {
        const currentUser = getUsuario();

        if (currentUser) {
            const token = localStorage.getItem('token');

            // Ranking Campeonato (Torneo Nacional)
            fetch(`${API_BASE_URL}/api/pronosticos/ranking/general`)
                .then(res => res.json())
                .then(data => {
                    if (!Array.isArray(data)) return;
                    setRankingCampeonato(data);
                    // Mapear fotos de ranking campeonato
                    setFotoPerfilMap(prev => {
                        const map = { ...prev };
                        data.forEach(u => { map[u.usuario] = u.foto_perfil; });
                        return map;
                    });
                });

            // Ranking Libertadores
            fetch(`${API_BASE_URL}/api/libertadores-rankings/actual`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            })
                .then(res => res.json())
                .then(data => {
                    if (data.ranking) {
                        setRankingLibertadores(data.ranking);
                        // Mapear fotos de ranking libertadores (usa 'nombre' en lugar de 'nombre_usuario')
                        setFotoPerfilMap(prev => {
                            const map = { ...prev };
                            data.ranking.forEach(u => {
                                map[u.nombre] = u.foto_perfil;
                            });
                            return map;
                        });
                    }
                })
                .catch(err => console.error('Error al cargar ranking Libertadores:', err));

            // Ranking Sudamericana
            fetch(`${API_BASE_URL}/api/sudamericana-rankings/actual`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            })
                .then(res => res.json())
                .then(data => {
                    if (data.ranking) {
                        setRankingSudamericana(data.ranking);
                        // Mapear fotos de ranking sudamericana
                        setFotoPerfilMap(prev => {
                            const map = { ...prev };
                            data.ranking.forEach(u => {
                                map[u.nombre] = u.foto_perfil;
                            });
                            return map;
                        });
                    }
                })
                .catch(err => console.error('Error al cargar ranking Sudamericana:', err));

            // Ranking Mundial
            fetch(`${API_BASE_URL}/api/mundial-rankings/actual`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            })
                .then(res => res.json())
                .then(data => {
                    if (data.ranking) {
                        setRankingMundial(data.ranking);
                        setFotoPerfilMap(prev => {
                            const map = { ...prev };
                            data.ranking.forEach(u => {
                                map[u.nombre] = u.foto_perfil;
                            });
                            return map;
                        });
                    }
                })
                .catch(err => console.error('Error al cargar ranking Mundial:', err));

            // Si es admin, cargar todos los usuarios
            if (currentUser.rol === 'admin') {
                cargarUsuarios();
            }
        }
    }, []); // Solo ejecutar una vez al montar el componente

    // Config de accesos visibles en el Home (público, aplica estés logueado o no)
    useEffect(() => {
        fetch(`${API_BASE_URL}/api/home-config`)
            .then(res => res.json())
            .then(data => setHomeConfig(data))
            .catch(() => setHomeConfig({}));
    }, []);

    // El Ranking de la Vergüenza recién tiene datos útiles a partir de
    // octubre (ver GET /api/ranking-unificado/vergonzosa), así que el acceso
    // directo tampoco se muestra antes de esa fecha.
    const vergonzosaDisponible = new Date().getMonth() >= 9; // 0=enero ... 9=octubre
    const accesosVisibles = ACCESOS
        .filter(a => !homeConfig || homeConfig[a.clave] !== false)
        .filter(a => a.clave !== 'ranking_vergonzoso' || vergonzosaDisponible);
    const mostrarCopaGinoPerez = !homeConfig || homeConfig.copa_gino_perez !== false;

    const cargarUsuarios = async () => {
        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`${API_BASE_URL}/api/usuarios/admin`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!res.ok) {
                console.warn('No se pudo cargar usuarios admin');
                return;
            }

            const data = await res.json();
            setUsuarios(data);
        } catch (error) {
            console.warn('Error cargando usuarios:', error);
        }
    };

    const handleCrearUsuario = async (e) => {
        e.preventDefault();
        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`${API_BASE_URL}/api/usuarios/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(formNuevo)
            });

            if (res.ok) {
                alert('✅ Usuario creado exitosamente');
                setFormNuevo({ nombre: '', email: '', password: '', rol: 'jugador' });
                cargarUsuarios();
            } else {
                const error = await res.json();
                alert('❌ Error: ' + error.error);
            }
        } catch (error) {
            console.error('Error al crear usuario:', error);
            alert('❌ Error al crear usuario');
        }
    };

    const handleActualizarUsuario = async () => {
        if (!usuarioEditando) return;

        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`${API_BASE_URL}/api/admin/actualizar-usuario/${usuarioEditando.id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    nombre: usuarioEditando.nombre,
                    email: usuarioEditando.email,
                    rol: usuarioEditando.rol,
                    activo: usuarioEditando.activo,
                    foto_perfil: usuarioEditando.foto_perfil || null,
                    activo_torneo_nacional: usuarioEditando.activo_torneo_nacional,
                    activo_libertadores: usuarioEditando.activo_libertadores,
                    activo_sudamericana: usuarioEditando.activo_sudamericana,
                    activo_mundial: usuarioEditando.activo_mundial,
                    activo_copa_gino_perez: usuarioEditando.activo_copa_gino_perez
                })
            });

            if (res.ok) {
                alert('✅ Usuario actualizado');

                // Si el usuario editado es el mismo que está logueado, actualizar localStorage
                if (usuario && usuarioEditando.id === usuario.id) {
                    const usuarioActualizado = {
                        ...usuario,
                        nombre: usuarioEditando.nombre,
                        email: usuarioEditando.email,
                        rol: usuarioEditando.rol,
                        activo: usuarioEditando.activo,
                        foto_perfil: usuarioEditando.foto_perfil,
                        activo_torneo_nacional: usuarioEditando.activo_torneo_nacional,
                        activo_libertadores: usuarioEditando.activo_libertadores,
                        activo_sudamericana: usuarioEditando.activo_sudamericana,
                        activo_mundial: usuarioEditando.activo_mundial,
                        activo_copa_gino_perez: usuarioEditando.activo_copa_gino_perez
                    };
                    localStorage.setItem('usuario', JSON.stringify(usuarioActualizado));
                    console.log('✅ Usuario actualizado en localStorage:', usuarioActualizado);
                }

                setUsuarioEditando(null);
                cargarUsuarios();
            } else {
                alert('❌ Error al actualizar usuario');
            }
        } catch (error) {
            console.error('Error al actualizar usuario:', error);
            alert('❌ Error al actualizar usuario');
        }
    };

    const handleEliminarUsuario = async (id, nombre) => {
        if (!confirm(`¿Estás seguro de eliminar al usuario "${nombre}"?`)) return;

        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`${API_BASE_URL}/api/admin/eliminar-usuario/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                alert('✅ Usuario eliminado');
                cargarUsuarios();
            } else {
                const error = await res.json();
                alert('❌ Error: ' + error.error);
            }
        } catch (error) {
            console.error('Error al eliminar usuario:', error);
            alert('❌ Error al eliminar usuario');
        }
    };

    const handleToggleActivo = async (id, activoActual) => {
        try {
            const token = localStorage.getItem('token');
            const endpoint = activoActual
                ? `${API_BASE_URL}/api/admin/desactivar-usuario/${id}`
                : `${API_BASE_URL}/api/admin/activar-usuario/${id}`;

            const res = await fetch(endpoint, {
                method: 'PATCH',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                cargarUsuarios();
            }
        } catch (error) {
            console.error('Error al cambiar estado:', error);
        }
    };

    // Activar modo edición masiva
    const handleActivarEdicionMasiva = () => {
        setModoEdicionMasiva(true);
        setUsuariosEditandoMasivo([...usuarios]); // Clonar array de usuarios
        setUsuarioEditando(null); // Desactivar edición individual
    };

    // Cancelar modo edición masiva
    const handleCancelarEdicionMasiva = () => {
        if (confirm('¿Cancelar todos los cambios pendientes?')) {
            setModoEdicionMasiva(false);
            setUsuariosEditandoMasivo([]);
        }
    };

    // Actualizar un campo de un usuario específico en modo masivo
    const handleCambioMasivo = (index, campo, valor) => {
        const nuevosUsuarios = [...usuariosEditandoMasivo];
        nuevosUsuarios[index] = {
            ...nuevosUsuarios[index],
            [campo]: valor
        };
        setUsuariosEditandoMasivo(nuevosUsuarios);
    };

    // Guardar todos los usuarios editados
    const handleGuardarTodosMasivo = async () => {
        if (!confirm(`¿Guardar cambios de ${usuariosEditandoMasivo.length} usuarios?`)) return;

        const token = localStorage.getItem('token');
        let exitosos = 0;
        let fallidos = 0;

        for (let i = 0; i < usuariosEditandoMasivo.length; i++) {
            const u = usuariosEditandoMasivo[i];

            try {
                const res = await fetch(`${API_BASE_URL}/api/admin/actualizar-usuario/${u.id}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        nombre: u.nombre,
                        email: u.email,
                        rol: u.rol,
                        activo: u.activo,
                        foto_perfil: u.foto_perfil || null,
                        activo_torneo_nacional: u.activo_torneo_nacional,
                        activo_libertadores: u.activo_libertadores,
                        activo_sudamericana: u.activo_sudamericana,
                        activo_mundial: u.activo_mundial,
                        activo_copa_gino_perez: u.activo_copa_gino_perez
                    })
                });

                if (res.ok) {
                    exitosos++;
                } else {
                    fallidos++;
                    console.error(`Error al actualizar usuario ${u.nombre}`);
                }
            } catch (error) {
                fallidos++;
                console.error(`Error al actualizar usuario ${u.nombre}:`, error);
            }
        }

        alert(`✅ Guardados: ${exitosos}\n❌ Errores: ${fallidos}`);

        // Actualizar localStorage si el usuario logueado fue editado
        const usuarioActual = getUsuario();
        if (usuarioActual) {
            const usuarioEditado = usuariosEditandoMasivo.find(u => u.id === usuarioActual.id);
            if (usuarioEditado) {
                localStorage.setItem('usuario', JSON.stringify(usuarioEditado));
            }
        }

        setModoEdicionMasiva(false);
        setUsuariosEditandoMasivo([]);
        cargarUsuarios();
    };

    // Componente de Top 3
    const Top3Component = ({ title, ranking, emoji }) => {
        const top3 = ranking.slice(0, 3);

        if (top3.length === 0) return null;

        const medalColors = ["from-gold-500 to-gold-600", "from-slate-300 to-slate-400", "from-amber-700 to-amber-800"];

        return (
            <Card className="mb-4">
                <CardBody>
                    <h4 className="text-center font-bold text-ink-950 mb-4">{emoji} {title}</h4>
                    <div className="flex justify-center gap-4 sm:gap-8 flex-wrap">
                        {top3.map((p, idx) => {
                            // Manejar diferentes estructuras de datos
                            const usuarioNombre = p.usuario || p.nombre || p.nombre_usuario;
                            const puntaje = p.puntaje_total || p.puntaje || p.puntos_acumulados || p.total;
                            const key = p.usuario_id || p.id || usuarioNombre;

                            return (
                                <div key={key} className="text-center" style={{ minWidth: 110 }}>
                                    <div className={`mx-auto mb-2 flex items-center justify-center rounded-full bg-gradient-to-br ${medalColors[idx]} w-16 h-16 p-1`}>
                                        <Avatar nombre={usuarioNombre} foto={fotoPerfilMap[usuarioNombre]} size={58} />
                                    </div>
                                    <div className="font-bold text-ink-950">{usuarioNombre}</div>
                                    <div className="text-ink-950/60 text-sm">{puntaje} pts</div>
                                    <div className="text-gold-400 font-extrabold text-lg">{idx + 1}°</div>
                                </div>
                            );
                        })}
                    </div>
                </CardBody>
            </Card>
        );
    };

    return (
        <div className="app-dark-shell">
        <div className="max-w-6xl mx-auto px-4 py-8 text-center">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-ink-950 mb-6">
                🏠 Bienvenido a Polla de Torneos
            </h1>

            {/* Botones de acceso directo al campeonato */}
            <div className="flex flex-wrap justify-center gap-2 mb-6">
                {accesosVisibles.map((a) => (
                    <Button
                        key={a.to}
                        variant={a.variant}
                        onClick={() => navigate(a.to)}
                        className="w-[104px] sm:w-[120px] flex-col px-[4.2px] py-[6.3px] gap-0.5"
                    >
                        <span className="text-xl">{a.emoji}</span>
                        <span className="text-xs sm:text-sm leading-tight">{a.label}</span>
                    </Button>
                ))}
                {usuario && (usuario.activo_copa_gino_perez || usuario.rol === 'admin') && mostrarCopaGinoPerez && (
                    <Button
                        variant="outline"
                        onClick={() => navigate("/copa-gino-perez")}
                        className="w-[104px] sm:w-[120px] flex-col px-[4.2px] py-[6.3px] gap-0.5"
                    >
                        <span className="text-xl">⚽</span>
                        <span className="text-xs sm:text-sm leading-tight">Copa Gino Pérez</span>
                    </Button>
                )}
            </div>

            {/* Hero Section con partidos destacados */}
            {usuario && <HeroSection />}

            {usuario && (
                <>
                    <div className="flex flex-wrap justify-center gap-3 my-4 [&>*]:w-full sm:[&>*]:w-[calc(50%-0.5rem)]">
                        <CuentaRegresivaGlobal />
                        <CuentaRegresivaLibertadores />
                        <CuentaRegresivaSudamericana />
                        <CuentaRegresivaMundial />
                        <CuentaRegresivaCopaGinoPerez />
                    </div>

                    {/* Top 3 Ranking Torneo Nacional - Solo si hay puntos */}
                    {rankingCampeonato.length > 0 && rankingCampeonato[0]?.puntaje_total > 0 && (
                        <Top3Component
                            title="Top 3 Torneo Nacional"
                            ranking={rankingCampeonato}
                            emoji="🏆"
                        />
                    )}

                    {/* Top 3 Ranking Libertadores - Solo si hay puntos */}
                    {rankingLibertadores.length > 0 && rankingLibertadores[0]?.puntos_acumulados > 0 && (
                        <Top3Component
                            title="Top 3 Copa Libertadores"
                            ranking={rankingLibertadores}
                            emoji="🔴"
                        />
                    )}

                    {/* Top 3 Ranking Sudamericana - Solo si hay puntos */}
                    {rankingSudamericana.length > 0 && rankingSudamericana[0]?.puntos_acumulados > 0 && (
                        <Top3Component
                            title="Top 3 Copa Sudamericana"
                            ranking={rankingSudamericana}
                            emoji="🟢"
                        />
                    )}

                    {/* Top 3 Ranking Mundial - Solo si hay puntos */}
                    {rankingMundial.length > 0 && rankingMundial[0]?.puntos_acumulados > 0 && (
                        <Top3Component
                            title="Top 3 Mundial"
                            ranking={rankingMundial}
                            emoji="🌍"
                        />
                    )}

                    {/* SECCIÓN DE ADMINISTRACIÓN DE USUARIOS - SOLO ADMIN */}
                    {esAdmin && (
                        <div className="mt-8 mb-4">
                            <Button
                                variant="primary"
                                size="lg"
                                onClick={() => setMostrarAdmin(!mostrarAdmin)}
                            >
                                {mostrarAdmin ? '🔒 Ocultar' : '👥'} Administración de Usuarios
                            </Button>

                            {mostrarAdmin && (
                                <Card className="mt-4 text-left" style={{ maxWidth: 1400, margin: '20px auto' }}>
                                    <CardBody>
                                        <h3 className="text-xl font-bold text-ink-950 mb-3">👥 Gestión de Usuarios</h3>

                                        {/* Leyenda */}
                                        <div className="rounded-lg bg-accent-500/15 border-2 border-ink-950 text-ink-950/80 text-sm p-3 mb-3">
                                            <strong className="text-accent-400">📋 Instrucciones:</strong> Haz clic en "✏️" para editar un usuario.
                                            Marca los checkboxes para activar/desactivar al usuario en cada competición específica.
                                            <br/>
                                            <strong>Competiciones:</strong> 🏆 Nacional | 🔴 Libertadores | 🟢 Sudamericana | 🌍 Copa del Mundo
                                        </div>

                                        {/* Botones de modo edición masiva */}
                                        <div className="mb-3 flex gap-2 justify-end">
                                            {!modoEdicionMasiva ? (
                                                <Button
                                                    variant="gold"
                                                    onClick={handleActivarEdicionMasiva}
                                                    disabled={usuarios.length === 0}
                                                >
                                                    📝 Modo Edición General
                                                </Button>
                                            ) : (
                                                <>
                                                    <Button variant="success" onClick={handleGuardarTodosMasivo}>
                                                        💾 Guardar Todos ({usuariosEditandoMasivo.length})
                                                    </Button>
                                                    <Button variant="outline" onClick={handleCancelarEdicionMasiva}>
                                                        ❌ Cancelar
                                                    </Button>
                                                </>
                                            )}
                                        </div>

                                        {/* Formulario para crear nuevo usuario */}
                                        <div className="mb-4 p-3 rounded-lg border border-ink-950/15 bg-black/5">
                                            <h5 className="font-bold text-ink-950 mb-2">➕ Crear Nuevo Usuario</h5>
                                            <form onSubmit={handleCrearUsuario} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                                                <input
                                                    type="text"
                                                    className="col-span-1 sm:col-span-1 rounded-lg bg-white border border-ink-950/25 px-3 py-2 text-sm text-ink-950 placeholder:text-ink-950/40"
                                                    placeholder="Nombre"
                                                    value={formNuevo.nombre}
                                                    onChange={(e) => setFormNuevo({...formNuevo, nombre: e.target.value})}
                                                    required
                                                />
                                                <input
                                                    type="email"
                                                    className="rounded-lg bg-white border border-ink-950/25 px-3 py-2 text-sm text-ink-950 placeholder:text-ink-950/40"
                                                    placeholder="Email"
                                                    value={formNuevo.email}
                                                    onChange={(e) => setFormNuevo({...formNuevo, email: e.target.value})}
                                                    required
                                                />
                                                <input
                                                    type="password"
                                                    className="rounded-lg bg-white border border-ink-950/25 px-3 py-2 text-sm text-ink-950 placeholder:text-ink-950/40"
                                                    placeholder="Contraseña"
                                                    value={formNuevo.password}
                                                    onChange={(e) => setFormNuevo({...formNuevo, password: e.target.value})}
                                                    required
                                                />
                                                <select
                                                    className="rounded-lg bg-white border border-ink-950/25 px-3 py-2 text-sm text-ink-950"
                                                    value={formNuevo.rol}
                                                    onChange={(e) => setFormNuevo({...formNuevo, rol: e.target.value})}
                                                >
                                                    <option value="jugador">Jugador</option>
                                                    <option value="tesorero">Tesorero</option>
                                                    <option value="admin">Admin</option>
                                                </select>
                                                <Button type="submit" variant="success" className="w-full">
                                                    ➕ Crear
                                                </Button>
                                            </form>
                                        </div>

                                        {/* Tabla de usuarios */}
                                        <div className="overflow-x-auto rounded-lg border border-ink-950/15">
                                            <table className="w-full text-sm text-ink-950/80">
                                                <thead className="bg-ink-950 text-white">
                                                    <tr>
                                                        <th className="p-2 text-left">ID</th>
                                                        <th className="p-2">Foto</th>
                                                        <th className="p-2 text-left">Nombre</th>
                                                        <th className="p-2 text-left">Email</th>
                                                        <th className="p-2">Rol</th>
                                                        <th className="p-2">General</th>
                                                        <th className="p-2">🏆 Nacional</th>
                                                        <th className="p-2">🔴 Libertadores</th>
                                                        <th className="p-2">🟢 Sudamericana</th>
                                                        <th className="p-2">🌍 Mundial</th>
                                                        <th className="p-2">⚽ Copa Gino Pérez</th>
                                                        <th className="p-2">Acciones</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-white/10">
                                                    {modoEdicionMasiva ? (
                                                        // Modo edición masiva - todos los usuarios editables
                                                        usuariosEditandoMasivo.map((u, index) => (
                                                            <tr key={u.id} className="bg-accent-500/15">
                                                                <td className="p-2">{u.id}</td>
                                                                <td className="p-2">
                                                                    <div className="flex flex-col items-center gap-1">
                                                                        <Avatar nombre={u.nombre} foto={u.foto_perfil} size={36} />
                                                                        <input
                                                                            type="text"
                                                                            className="w-28 rounded bg-white border border-ink-950/25 px-2 py-1 text-xs text-ink-950"
                                                                            placeholder="nombre_foto.jpg"
                                                                            value={u.foto_perfil || ''}
                                                                            onChange={(e) => handleCambioMasivo(index, 'foto_perfil', e.target.value)}
                                                                        />
                                                                    </div>
                                                                </td>
                                                                <td className="p-2">
                                                                    <input
                                                                        type="text"
                                                                        className="w-full rounded bg-white border border-ink-950/25 px-2 py-1 text-ink-950"
                                                                        value={u.nombre}
                                                                        onChange={(e) => handleCambioMasivo(index, 'nombre', e.target.value)}
                                                                    />
                                                                </td>
                                                                <td className="p-2">
                                                                    <input
                                                                        type="email"
                                                                        className="w-full rounded bg-white border border-ink-950/25 px-2 py-1 text-ink-950"
                                                                        value={u.email}
                                                                        onChange={(e) => handleCambioMasivo(index, 'email', e.target.value)}
                                                                    />
                                                                </td>
                                                                <td className="p-2">
                                                                    <select
                                                                        className="rounded bg-white border border-ink-950/25 px-2 py-1 text-ink-950"
                                                                        value={u.rol}
                                                                        onChange={(e) => handleCambioMasivo(index, 'rol', e.target.value)}
                                                                    >
                                                                        <option value="jugador">Jugador</option>
                                                                        <option value="tesorero">Tesorero</option>
                                                                        <option value="admin">Admin</option>
                                                                    </select>
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={u.activo}
                                                                        onChange={(e) => handleCambioMasivo(index, 'activo', e.target.checked)}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={u.activo_torneo_nacional || false}
                                                                        onChange={(e) => handleCambioMasivo(index, 'activo_torneo_nacional', e.target.checked)}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={u.activo_libertadores || false}
                                                                        onChange={(e) => handleCambioMasivo(index, 'activo_libertadores', e.target.checked)}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={u.activo_sudamericana || false}
                                                                        onChange={(e) => handleCambioMasivo(index, 'activo_sudamericana', e.target.checked)}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={u.activo_mundial || false}
                                                                        onChange={(e) => handleCambioMasivo(index, 'activo_mundial', e.target.checked)}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={u.activo_copa_gino_perez || false}
                                                                        onChange={(e) => handleCambioMasivo(index, 'activo_copa_gino_perez', e.target.checked)}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <span className="text-ink-950/60 text-xs">Edición masiva</span>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    ) : (
                                                        // Modo normal - edición individual
                                                        usuarios.map(u => (
                                                        usuarioEditando?.id === u.id ? (
                                                            // Modo edición
                                                            <tr key={u.id} className="bg-gold-500/10">
                                                                <td className="p-2">{u.id}</td>
                                                                <td className="p-2">
                                                                    <div className="flex flex-col items-center gap-1">
                                                                        <Avatar nombre={usuarioEditando.nombre} foto={usuarioEditando.foto_perfil} size={36} />
                                                                        <input
                                                                            type="text"
                                                                            className="w-28 rounded bg-white border border-ink-950/25 px-2 py-1 text-xs text-ink-950"
                                                                            placeholder="nombre_foto.jpg"
                                                                            value={usuarioEditando.foto_perfil || ''}
                                                                            onChange={(e) => setUsuarioEditando({...usuarioEditando, foto_perfil: e.target.value})}
                                                                        />
                                                                    </div>
                                                                </td>
                                                                <td className="p-2">
                                                                    <input
                                                                        type="text"
                                                                        className="w-full rounded bg-white border border-ink-950/25 px-2 py-1 text-ink-950"
                                                                        value={usuarioEditando.nombre}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, nombre: e.target.value})}
                                                                    />
                                                                </td>
                                                                <td className="p-2">
                                                                    <input
                                                                        type="email"
                                                                        className="w-full rounded bg-white border border-ink-950/25 px-2 py-1 text-ink-950"
                                                                        value={usuarioEditando.email}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, email: e.target.value})}
                                                                    />
                                                                </td>
                                                                <td className="p-2">
                                                                    <select
                                                                        className="rounded bg-white border border-ink-950/25 px-2 py-1 text-ink-950"
                                                                        value={usuarioEditando.rol}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, rol: e.target.value})}
                                                                    >
                                                                        <option value="jugador">Jugador</option>
                                                                        <option value="tesorero">Tesorero</option>
                                                                        <option value="admin">Admin</option>
                                                                    </select>
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={usuarioEditando.activo}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, activo: e.target.checked})}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={usuarioEditando.activo_torneo_nacional || false}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, activo_torneo_nacional: e.target.checked})}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={usuarioEditando.activo_libertadores || false}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, activo_libertadores: e.target.checked})}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={usuarioEditando.activo_sudamericana || false}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, activo_sudamericana: e.target.checked})}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={usuarioEditando.activo_mundial || false}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, activo_mundial: e.target.checked})}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={usuarioEditando.activo_copa_gino_perez || false}
                                                                        onChange={(e) => setUsuarioEditando({...usuarioEditando, activo_copa_gino_perez: e.target.checked})}
                                                                    />
                                                                </td>
                                                                <td className="p-2 text-center whitespace-nowrap">
                                                                    <Button size="sm" variant="success" className="mr-1" onClick={handleActualizarUsuario}>
                                                                        ✅
                                                                    </Button>
                                                                    <Button size="sm" variant="outline" onClick={() => setUsuarioEditando(null)}>
                                                                        ❌
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        ) : (
                                                            // Modo vista
                                                            <tr key={u.id} className="hover:bg-black/5">
                                                                <td className="p-2">{u.id}</td>
                                                                <td className="p-2">
                                                                    <div className="flex justify-center">
                                                                        <Avatar nombre={u.nombre} foto={u.foto_perfil} size={36} />
                                                                    </div>
                                                                </td>
                                                                <td className="p-2 font-semibold text-ink-950">{u.nombre}</td>
                                                                <td className="p-2 text-xs text-ink-950/60">{u.email}</td>
                                                                <td className="p-2 text-center">
                                                                    <Badge variant={u.rol === 'admin' ? 'lose' : 'accent'}>{u.rol}</Badge>
                                                                </td>
                                                                <td className="p-2 text-center">{u.activo ? '✅' : '❌'}</td>
                                                                <td className="p-2 text-center">{u.activo_torneo_nacional ? '✅' : '❌'}</td>
                                                                <td className="p-2 text-center">{u.activo_libertadores ? '✅' : '❌'}</td>
                                                                <td className="p-2 text-center">{u.activo_sudamericana ? '✅' : '❌'}</td>
                                                                <td className="p-2 text-center">{u.activo_mundial ? '✅' : '❌'}</td>
                                                                <td className="p-2 text-center">{u.activo_copa_gino_perez ? '✅' : '❌'}</td>
                                                                <td className="p-2 text-center whitespace-nowrap">
                                                                   <Button
                                                                        size="sm"
                                                                        variant="gold"
                                                                        className="mr-1"
                                                                        onClick={() => setUsuarioEditando({...u})}
                                                                        disabled={modoEdicionMasiva}
                                                                    >
                                                                        ✏️
                                                                    </Button>
                                                                    <Button
                                                                        size="sm"
                                                                        variant="danger"
                                                                        onClick={() => handleEliminarUsuario(u.id, u.nombre)}
                                                                        disabled={u.id === usuario.id || modoEdicionMasiva}
                                                                    >
                                                                        🗑️
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        )
                                                    ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </CardBody>
                                </Card>
                            )}
                        </div>
                    )}

                    {/* Botón cambiar contraseña */}
                    <div className="mt-6">
                        <Button variant="outline" onClick={() => navigate("/cambiar-password")}>
                            Cambiar Contraseña
                        </Button>
                    </div>
                </>
            )}

            {/* Si no hay usuario logueado, mostrar opciones de registro/login */}
            {!usuario && (
                <div className="mt-6">
                    <p className="text-ink-950/70 mb-3">Para participar, debes estar registrado.</p>
                    <div className="flex justify-center gap-3">
                        <Button variant="primary" onClick={() => navigate("/register")}>
                            Registrarse
                        </Button>
                        <Button variant="outline" onClick={() => navigate("/login")}>
                            Iniciar sesión
                        </Button>
                    </div>
                </div>
            )}
        </div>
        </div>
    );
}
