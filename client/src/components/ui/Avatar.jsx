const fotoUrl = (foto) => {
  if (!foto) return null;
  return foto.startsWith("/") ? foto : `/perfil/${foto}`;
};

export default function Avatar({ nombre = "", foto, size = 40, className = "" }) {
  const src = fotoUrl(foto);
  const style = { width: size, height: size, fontSize: size * 0.4 };

  if (src) {
    return (
      <img
        src={src}
        alt={nombre}
        style={style}
        className={`rounded-full object-cover border-2 border-ink-950 shrink-0 ${className}`}
        onError={(e) => {
          e.target.style.display = "none";
        }}
      />
    );
  }

  return (
    <div
      style={style}
      className={`rounded-full border-2 border-ink-950 bg-accent-500 flex items-center justify-center font-extrabold text-ink-950 shrink-0 ${className}`}
    >
      {(nombre || "U").charAt(0).toUpperCase()}
    </div>
  );
}
