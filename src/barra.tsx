import { BARRA, itemActivo } from './lib/rutas'
import { Icono, type NombreIcono } from './iconos'

/**
 * Secciones de la app. Desde --breakpoint-barra son las dos cápsulas de vidrio de la barra de arriba («Crear plan» y las secciones, con ícono y nombre siempre a la vista);
 * más angosto es un cajón lateral que abre el botón de menú (`abierta`) y cierra Escape, el fondo o cualquier enlace. Los estilos viven en index.css (.barra).
 * Es una sola <nav> con una sola lista de enlaces: el cajón y la barra son el mismo código.
 */
export function Barra({ ruta, abierta, onElegir, onCerrar }: { ruta: string[]; abierta: boolean; onElegir: () => void; onCerrar: () => void }) {
  const activa = itemActivo(ruta)
  const [crear, ...resto] = BARRA
  const item = (clave: string, href: string, texto: string, actual: boolean, clase: string) => (
    <a key={clave} href={href} aria-current={actual ? 'page' : undefined} className={`${clase}${actual ? ' activo' : ''}`}>
      <Icono nombre={clave as NombreIcono} /><span>{texto}</span>
    </a>
  )
  return (
    // El clic en cualquier enlace cierra el cajón del celular, aunque se toque la pantalla donde ya se está (la ruta no cambia y el efecto de ruta no corre).
    <nav id="barra" aria-label="Secciones" data-abierta={abierta || undefined} onClick={(e) => { if ((e.target as HTMLElement).closest('a')) onElegir() }} className="barra print:hidden">
      <div className="barra-izq">{item(crear.clave, crear.href, crear.texto, activa === crear.clave, 'crear')}</div>
      <div className="barra-centro">
        {item('inicio', '#/', 'Inicio', ruta.length === 0, 'item')}
        {resto.map((m) => item(m.clave, m.href, m.texto, activa === m.clave, 'item'))}
      </div>
      <button type="button" onClick={onCerrar} className="cerrar"><Icono nombre="cerrar" /><span>Cerrar menú</span></button>
    </nav>
  )
}
