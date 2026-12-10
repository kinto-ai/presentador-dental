// La rueda de 8 categorías de la portada: un gajo por categoría, con dos estados, "sin hallazgos" y "atención". Se distinguen también en blanco y negro:
// el de atención es oscuro y lleva su número en blanco; el que no tiene hallazgos es claro, con su número oscuro, y la lista dice la palabra de cada uno.
import { G, Path, Svg, Text, View } from '@react-pdf/renderer'
import { CATEGORIAS, type CategoriaId } from '../../dentadura/mapa'
import { ATENCION, BIEN, gajo, punto } from '../../dentadura/ruedaGeometria'

export { ATENCION, BIEN }
const TINTA = '#14171A'
const GRIS = '#5F6670'

function Rueda({ rueda, tam }: { rueda: Record<CategoriaId, boolean>; tam: number }) {
  const c = tam / 2, r1 = c - 2, r0 = r1 * 0.44
  const n = CATEGORIAS.filter((k) => rueda[k.id]).length
  return (
    <Svg width={tam} height={tam} viewBox={`0 0 ${tam} ${tam}`}>
      {CATEGORIAS.map((k, i) => {
        const e = rueda[k.id] ? ATENCION : BIEN
        const a0 = i * 45 + 1.5, a1 = (i + 1) * 45 - 1.5
        const [x, y] = punto(c, c, (r0 + r1) / 2, i * 45 + 22.5).split(' ').map(Number)
        return (
          <G key={k.id}>
            <Path d={gajo(c, c, r0, r1, a0, a1)} fill={e.fondo} stroke={e.borde} strokeWidth={rueda[k.id] ? 1.6 : 1} />
            <Text x={x} y={y + 4} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700, fontFamily: 'DM Sans' }} fill={e.tinta}>{String(i + 1)}</Text>
          </G>
        )
      })}
      <Text x={c} y={c + 3} textAnchor="middle" style={{ fontSize: 17, fontWeight: 700, fontFamily: 'DM Sans' }} fill={TINTA}>{String(n)}</Text>
      <Text x={c} y={c + 13} textAnchor="middle" style={{ fontSize: 6.5, fontFamily: 'DM Sans' }} fill={GRIS}>de 8</Text>
    </Svg>
  )
}

/** La rueda con su lista al lado: cada fila repite el número del gajo, el nombre de la categoría y la palabra "Sin hallazgos" o "Atención". */
export function RuedaConLista({ rueda, tam = 118, ancho, sinClasificar = 0 }: { rueda: Record<CategoriaId, boolean>; tam?: number; ancho: number; sinClasificar?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', width: ancho }}>
      <Rueda rueda={rueda} tam={tam} />
      <View style={{ marginLeft: 22, width: ancho - tam - 22 }}>
        {CATEGORIAS.map((k, i) => {
          const e = rueda[k.id] ? ATENCION : BIEN
          return (
            <View key={k.id} wrap={false} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 1.5 }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: e.fondo, borderWidth: 1, borderColor: e.borde, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 7.5, fontWeight: 700, color: e.tinta, lineHeight: 1 }}>{i + 1}</Text>
              </View>
              <Text style={{ marginLeft: 7, fontSize: 9, flexGrow: 1 }}>{k.texto}</Text>
              <Text style={{ fontSize: 8, fontWeight: rueda[k.id] ? 700 : 400, color: rueda[k.id] ? ATENCION.borde : BIEN.tinta }}>{rueda[k.id] ? 'Atención' : 'Sin hallazgos'}</Text>
            </View>
          )
        })}
        {sinClasificar > 0 && (
          <Text style={{ marginTop: 4, fontSize: 8, color: GRIS }}>
            {sinClasificar === 1 ? 'Además hay 1 hallazgo que esta rueda no clasifica; está en el diagnóstico.' : `Además hay ${sinClasificar} hallazgos que esta rueda no clasifica; están en el diagnóstico.`}
          </Text>
        )}
      </View>
    </View>
  )
}
