// Íconos de línea de una tinta (trazo de 1,75 en 24x24), los de la maqueta aprobada. Propios, sin librería.
const TRAZOS = {
  crear: { cap: 'round', d: <path d="M12 5.5v13M5.5 12h13" /> },
  inicio: { cap: 'butt', d: <path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z" /> },
  pacientes: { cap: 'round', d: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c.8-3.3 3.5-5 7-5s6.2 1.7 7 5" /></> },
  planes: { cap: 'round', d: <><rect x="5" y="4" width="14" height="16.5" rx="2.5" /><path d="M9 9h6M9 13h6M9 17h3" /></> },
  valores: { cap: 'round', d: <><path d="M4 12.5 12.5 4H20v7.5L11.5 20z" /><circle cx="15.75" cy="8.25" r="1.25" /></> },
  documentos: { cap: 'round', d: <path d="M7 3.5h7l4.5 4.5V20.5H7zM14 3.5V8h4.5M10 13h5.5M10 16.5h5.5" /> },
  tratamientos: { cap: 'round', d: <path d="M8 4C5.8 4 4.5 5.7 4.5 8c0 2 .8 3 1.3 5 .5 2.1.5 7 2.1 7 1.8 0 1.2-5.3 4.1-5.3S14.3 20 16.1 20c1.6 0 1.6-4.9 2.1-7 .5-2 1.3-3 1.3-5 0-2.3-1.3-4-3.5-4-1.7 0-2.6.9-4 .9S9.7 4 8 4z" /> },
  cerrar: { cap: 'round', d: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /> },
  menu: { cap: 'round', d: <path d="M4.5 7h15M4.5 12h15M4.5 17h15" /> },
  // Del Plan: flechas, volver, asa de arrastre, basurero y lupa (mismo trazo que los de la barra).
  abajo: { cap: 'round', d: <path d="M6 9l6 6 6-6" /> },
  arriba: { cap: 'round', d: <path d="M6 15l6-6 6 6" /> },
  volver: { cap: 'round', d: <path d="M15 6l-6 6 6 6" /> },
  asa: { cap: 'round', d: <g fill="currentColor" stroke="none"><circle cx="9" cy="6.5" r="1.4" /><circle cx="15" cy="6.5" r="1.4" /><circle cx="9" cy="12" r="1.4" /><circle cx="15" cy="12" r="1.4" /><circle cx="9" cy="17.5" r="1.4" /><circle cx="15" cy="17.5" r="1.4" /></g> },
  basurero: { cap: 'round', d: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.2a1.3 1.3 0 0 0 1.3 1.3h6.6a1.3 1.3 0 0 0 1.3-1.3L17.5 7M10 11v6M14 11v6" /> },
  buscar: { cap: 'round', d: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.3-4.3" /></> },
} as const

export type NombreIcono = keyof typeof TRAZOS

export function Icono({ nombre, className }: { nombre: NombreIcono; className?: string }) {
  const t = TRAZOS[nombre]
  return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap={t.cap} strokeLinejoin="round">{t.d}</svg>
}
