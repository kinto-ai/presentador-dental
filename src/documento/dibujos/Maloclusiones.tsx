// Dibujos de las maloclusiones más comunes, "así debería ser" y "así está usted". Líneas simples, propias, en gris (lo ideal) o en el color de la clínica (su caso).
// Dos vistas: de lado (la mordida: Clase II, Clase III, abierta, profunda, resalte, cruzada anterior) y de frente (apiñamiento, diastema, línea media, cruzada posterior).
import { G, Line, Rect, Svg } from '@react-pdf/renderer'
import { colorSuave } from '../color'

const ANCHO = 200
const ALTO = 100
type Props = { color: string; ancho?: number }

const Diente = ({ x, y, w, h, color, r = 4 }: { x: number; y: number; w: number; h: number; color: string; r?: number }) => (
  <Rect x={x} y={y} width={w} height={h} rx={r} ry={r} fill="#FFFFFF" stroke={color} strokeWidth={1.2} />
)
const Marco = ({ ancho = 200, children }: { ancho?: number; children: React.ReactNode }) => (
  <Svg width={ancho} height={(ancho * ALTO) / ANCHO} viewBox={`0 0 ${ANCHO} ${ALTO}`}>{children}</Svg>
)

/** De lado: el frente de la boca a la izquierda. `incisivos` y `molares` mueven la mandíbula (más es hacia atrás); `sobremordida` es cuánto se solapan los dientes de adelante (negativo: no se tocan). */
function DeLado({ color, ancho, incisivos, molares, sobremordida }: Props & { incisivos: number; molares: number; sobremordida: number }) {
  const y0 = 50
  const suave = colorSuave(color)
  const bajaSup = y0 + sobremordida / 2
  const subeInf = y0 - sobremordida / 2
  return (
    <Marco ancho={ancho}>
      <Rect x={12} y={4} width={176} height={14} rx={7} fill={suave} />
      <Rect x={12} y={82} width={176} height={14} rx={7} fill={suave} />
      <G>
        <Diente x={20 + 7 + incisivos} y={subeInf} w={13} h={82 - subeInf} color={color} r={5} />
        <Diente x={64 + molares} y={y0} w={24} h={32} color={color} />
        <Diente x={96 + molares} y={y0} w={40} h={32} color={color} />
        <Diente x={20} y={16} w={14} h={bajaSup - 16} color={color} r={5} />
        <Diente x={64} y={16} w={24} h={y0 - 16} color={color} />
        <Diente x={96} y={16} w={40} h={y0 - 16} color={color} />
      </G>
    </Marco>
  )
}

/** Seis dientes de arriba vistos de frente. `apretado` los junta y los desordena; `hueco` abre un espacio entre los dos del centro. */
function DeFrente({ color, ancho, apretado = false, hueco = 0 }: Props & { apretado?: boolean; hueco?: number }) {
  const formas = [{ w: 24, h: 40 }, { w: 22, h: 36 }, { w: 27, h: 44 }, { w: 27, h: 44 }, { w: 22, h: 36 }, { w: 24, h: 40 }]
  const separacion = apretado ? -7 : 2
  const subidas = apretado ? [6, -7, 8, -5, 7, -3] : [0, 0, 0, 0, 0, 0]
  const total = formas.reduce((s, f) => s + f.w, 0) + separacion * 5 + hueco
  let x = (ANCHO - total) / 2
  return (
    <Marco ancho={ancho}>
      <Rect x={12} y={4} width={176} height={14} rx={7} fill={colorSuave(color)} />
      {formas.map((f, i) => {
        if (i === 3) x += hueco
        const d = <Diente key={i} x={x} y={22 + (apretado ? subidas[i] : 0) + (44 - f.h) / 2} w={f.w} h={f.h} color={color} r={7} />
        x += f.w + separacion
        return d
      })}
    </Marco>
  )
}

/** Arriba y abajo de frente con la línea media de cada arcada. */
function LineaMedia({ color, ancho, desvio }: Props & { desvio: number }) {
  const fila = (y: number, h: number, centro: number) => [0, 1, 2, 3, 4, 5].map((i) => <Diente key={`${y}-${i}`} x={centro - 66 + i * 22 + 1} y={y} w={20} h={h} color={color} r={6} />)
  return (
    <Marco ancho={ancho}>
      {fila(8, 40, 100)}
      {fila(52, 36, 100 + desvio)}
      <Line x1={100} y1={2} x2={100} y2={98} stroke="#8A9199" strokeWidth={0.8} strokeDasharray="3 2" />
      {desvio !== 0 && <Line x1={100 + desvio} y1={2} x2={100 + desvio} y2={98} stroke={color} strokeWidth={1.2} strokeDasharray="3 2" />}
    </Marco>
  )
}

/** De frente a la altura de las muelas: lo normal es que las de arriba rodeen a las de abajo; cruzada es al revés en un lado. */
function CruzadaPosterior({ color, ancho, cruzada }: Props & { cruzada: boolean }) {
  const derechaSup = cruzada ? 122 : 142
  const derechaInf = cruzada ? 146 : 132
  return (
    <Marco ancho={ancho}>
      <Rect x={12} y={4} width={176} height={14} rx={7} fill={colorSuave(color)} />
      <Rect x={12} y={82} width={176} height={14} rx={7} fill={colorSuave(color)} />
      <Diente x={36} y={16} w={34} h={34} color={color} />
      <Diente x={derechaSup} y={16} w={34} h={34} color={color} />
      <Diente x={44} y={50} w={30} h={32} color={color} />
      <Diente x={derechaInf} y={50} w={30} h={32} color={color} />
    </Marco>
  )
}

type Variante = (p: Props) => React.ReactElement
const VARIANTES: Record<string, { ideal: Variante; caso: Variante }> = {
  clase_II: { ideal: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={6} />, caso: (p) => <DeLado {...p} incisivos={14} molares={12} sobremordida={6} /> },
  clase_III: { ideal: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={6} />, caso: (p) => <DeLado {...p} incisivos={-14} molares={-12} sobremordida={6} /> },
  resalte: { ideal: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={6} />, caso: (p) => <DeLado {...p} incisivos={16} molares={0} sobremordida={6} /> },
  mordida_cruzada_anterior: { ideal: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={6} />, caso: (p) => <DeLado {...p} incisivos={-14} molares={0} sobremordida={6} /> },
  mordida_abierta: { ideal: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={6} />, caso: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={-12} /> },
  mordida_profunda: { ideal: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={6} />, caso: (p) => <DeLado {...p} incisivos={0} molares={0} sobremordida={26} /> },
  apinamiento: { ideal: (p) => <DeFrente {...p} />, caso: (p) => <DeFrente {...p} apretado /> },
  diastema: { ideal: (p) => <DeFrente {...p} />, caso: (p) => <DeFrente {...p} hueco={12} /> },
  desvio_linea_media: { ideal: (p) => <LineaMedia {...p} desvio={0} />, caso: (p) => <LineaMedia {...p} desvio={12} /> },
  mordida_cruzada_posterior: { ideal: (p) => <CruzadaPosterior {...p} cruzada={false} />, caso: (p) => <CruzadaPosterior {...p} cruzada /> },
}

export const tieneDibujo = (clave: string) => clave in VARIANTES

const GRIS = '#8A9199'

/** `ideal` en gris; `su caso` en el color de la clínica. Devuelve null si esa maloclusión no tiene dibujo (el documento muestra solo el texto). */
export function Maloclusion({ clave, caso, color, ancho = 200 }: { clave: string; caso: boolean; color: string; ancho?: number }) {
  const v = VARIANTES[clave]
  return v ? (caso ? v.caso : v.ideal)({ color: caso ? color : GRIS, ancho }) : null
}
