// components/Navbar.jsx
import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import NotificacionesCampana from "./NotificacionesCampana";

const navLinkClass = ({ isActive }) =>
  `px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
    isActive
      ? "bg-accent/15 text-accent-400"
      : "text-slate-300 hover:text-white hover:bg-white/5"
  }`;

export default function NavigationBar() {
  const navigate = useNavigate();
  const [menuAbierto, setMenuAbierto] = useState(false);

  const usuario = JSON.parse(localStorage.getItem("usuario"));
  const rol = usuario?.rol;

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario");
    setMenuAbierto(false);
    navigate("/login");
  };

  const cerrarMenu = () => setMenuAbierto(false);

  return (
    <header className="sticky top-0 z-50 bg-ink-950/95 backdrop-blur border-b border-white/10 text-white">
      <div className="mx-auto max-w-7xl px-4">
        <div className="flex items-center justify-between h-16 gap-3">
          <Link
            to="/"
            onClick={cerrarMenu}
            className="flex items-center gap-2 font-extrabold text-lg tracking-tight shrink-0"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent-500 to-accent-700 shadow-glow">
              ⚽
            </span>
            <span className="hidden sm:inline">
              Polla<span className="text-accent-400">Futbol</span>
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden lg:flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              Inicio
            </NavLink>
            <NavLink to="/rankings-historicos" className={navLinkClass}>
              🏆 Rankings
            </NavLink>
            {rol === "admin" && (
              <NavLink to="/admin" className={navLinkClass}>
                ⚙️ Admin
              </NavLink>
            )}
            {(rol === "admin" || rol === "tesorero") && (
              <NavLink to="/tesoreria" className={navLinkClass}>
                💰 Tesorería
              </NavLink>
            )}
          </nav>

          {/* Desktop right side */}
          <div className="hidden lg:flex items-center gap-3">
            {usuario ? (
              <>
                <NotificacionesCampana />
                <span className="text-sm text-slate-300">👤 {usuario.nombre}</span>
                <button
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-white/5 hover:bg-white/10 text-slate-200 transition-colors"
                >
                  Cerrar sesión
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold text-slate-200 hover:bg-white/5 transition-colors"
                >
                  Iniciar sesión
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-1.5 rounded-lg text-sm font-bold bg-gold-500 text-ink-950 hover:bg-gold-400 transition-colors shadow"
                >
                  Registrarse
                </Link>
              </>
            )}
          </div>

          {/* Mobile controls */}
          <div className="flex lg:hidden items-center gap-2">
            {usuario && <NotificacionesCampana />}
            <button
              aria-label="Abrir menú"
              onClick={() => setMenuAbierto((v) => !v)}
              className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-colors"
            >
              <span className="sr-only">Menú</span>
              {menuAbierto ? (
                <svg className="w-[22px] h-[22px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              ) : (
                <svg className="w-[22px] h-[22px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {menuAbierto && (
        <div className="lg:hidden border-t border-white/10 bg-ink-950">
          <nav className="flex flex-col gap-1 px-4 py-3">
            <NavLink to="/" end className={navLinkClass} onClick={cerrarMenu}>
              Inicio
            </NavLink>
            <NavLink to="/rankings-historicos" className={navLinkClass} onClick={cerrarMenu}>
              🏆 Rankings Históricos
            </NavLink>
            {rol === "admin" && (
              <NavLink to="/admin" className={navLinkClass} onClick={cerrarMenu}>
                ⚙️ Admin
              </NavLink>
            )}
            {(rol === "admin" || rol === "tesorero") && (
              <NavLink to="/tesoreria" className={navLinkClass} onClick={cerrarMenu}>
                💰 Tesorería
              </NavLink>
            )}
            <div className="h-px bg-white/10 my-2" />
            {usuario ? (
              <>
                <span className="px-3 py-1 text-sm text-slate-400">👤 {usuario.nombre}</span>
                <button
                  onClick={handleLogout}
                  className="text-left px-3 py-2 rounded-lg text-sm font-semibold bg-white/5 hover:bg-white/10 text-slate-200 transition-colors"
                >
                  Cerrar sesión
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={navLinkClass} onClick={cerrarMenu}>
                  Iniciar sesión
                </NavLink>
                <NavLink
                  to="/register"
                  onClick={cerrarMenu}
                  className="px-3 py-2 rounded-lg text-sm font-bold bg-gold-500 text-ink-950 text-center"
                >
                  Registrarse
                </NavLink>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
