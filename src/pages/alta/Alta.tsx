import { useEffect, useState, type ChangeEvent, type FormEvent, type InputHTMLAttributes } from 'react'
import { botonPrincipal, botonSecundario, campo, PiePagina, tarjeta } from '../../ui'

type Estado = { fase: 'cargando' } | { fase: 'no_disponible' } | { fase: 'error' } | { fase: 'formulario'; nombre: string } | { fase: 'listo'; correo: string }

const FORMA = /^[A-Za-z0-9_-]{43}$/
const FUNCION = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/alta-clinica`
export const ENLACE_VENCIDO = 'Este enlace ya no sirve; pídale uno nuevo al administrador.'

async function mirar(token: string): Promise<Estado> {
  if (!FORMA.test(token)) return { fase: 'no_disponible' } // ni sale a la red
  const r = await fetch(`${FUNCION}?t=${encodeURIComponent(token)}`, { referrerPolicy: 'no-referrer', cache: 'no-store' })
  const j = await r.json().catch(() => null)
  if (j?.estado === 'ok' && typeof j.nombre === 'string') return { fase: 'formulario', nombre: j.nombre }
  if (j?.estado === 'no_disponible') return { fase: 'no_disponible' }
  throw new Error('respuesta inesperada')
}

function Campo({ etiqueta, ayuda, ...props }: { etiqueta: string; ayuda?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm text-secundario">{etiqueta}</span>
      <input className={campo} {...props} />
      {ayuda && <span className="text-sm text-secundario">{ayuda}</span>}
    </label>
  )
}

/** La página que abre una clínica nueva desde el enlace de alta (/alta/:código): sin sesión. Crea la clínica y le manda al primer doctor la invitación para elegir su contraseña. */
export function Alta({ token }: { token: string }) {
  const [estado, setEstado] = useState<Estado>({ fase: 'cargando' })
  const [intento, setIntento] = useState(0)
  const [datos, setDatos] = useState({ nombre: '', telefono: '', direccion: '', correo: '', doctorNombre: '', doctorCorreo: '', codigoColegio: '' })
  const [enviando, setEnviando] = useState(false)
  const [problema, setProblema] = useState('')

  useEffect(() => {
    // El enlace no debe indexarse ni viajar como referencia a otro sitio (lleva el código de alta).
    const metas = [['robots', 'noindex, nofollow'], ['referrer', 'no-referrer']].map(([name, content]) => {
      const m = document.createElement('meta')
      m.name = name
      m.content = content
      document.head.appendChild(m)
      return m
    })
    document.title = 'Alta de la clínica'
    return () => metas.forEach((m) => m.remove())
  }, [])

  useEffect(() => {
    let vigente = true
    setEstado({ fase: 'cargando' })
    mirar(token).then((x) => {
      if (!vigente) return
      setEstado(x)
      if (x.fase === 'formulario') setDatos((d) => ({ ...d, nombre: x.nombre }))
    }).catch(() => vigente && setEstado({ fase: 'error' }))
    return () => { vigente = false }
  }, [token, intento])

  const poner = (k: keyof typeof datos) => (e: ChangeEvent<HTMLInputElement>) => { setDatos({ ...datos, [k]: e.target.value }); setProblema('') }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setProblema('')
    try {
      const r = await fetch(FUNCION, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, ...datos }), referrerPolicy: 'no-referrer', cache: 'no-store' })
      const j = await r.json().catch(() => null)
      if (r.ok && j?.ok === true) setEstado({ fase: 'listo', correo: datos.doctorCorreo.trim() })
      else if (r.status === 410 || j?.estado === 'no_disponible') setEstado({ fase: 'no_disponible' })
      else setProblema(typeof j?.mensaje === 'string' ? j.mensaje : 'No se pudo completar el alta. Intente de nuevo en unos minutos.')
    } catch {
      setProblema('No pudimos conectar. Revise su internet e intente de nuevo.')
    }
    setEnviando(false)
  }

  return (
    <main className="fundido mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <p className="text-lg font-bold tracking-tight">Presentador Dental</p>
      <h1 className="text-3xl font-semibold leading-tight">Alta de su clínica</h1>
      {estado.fase === 'cargando' ? (
        <p className="text-secundario">Cargando…</p>
      ) : estado.fase === 'error' ? (
        <div role="alert" className="flex flex-col items-start gap-4 rounded-[10px] bg-alerta-fondo px-4 py-3 text-alerta">
          <p>No pudimos cargar la página. Revise su internet e intente de nuevo.</p>
          <button className={botonSecundario} onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
        </div>
      ) : estado.fase === 'no_disponible' ? (
        <p role="status" className={`${tarjeta} p-6`}>{ENLACE_VENCIDO}</p>
      ) : estado.fase === 'listo' ? (
        <div role="status" className={`${tarjeta} flex flex-col gap-3 p-6`}>
          <p className="text-xl font-semibold">Su clínica quedó creada</p>
          <p>Le enviamos una invitación a <strong className="break-all">{estado.correo}</strong>. Ábrala para elegir su contraseña y entrar.</p>
          <p className="text-secundario">Si no la ve en unos minutos, revise la carpeta de correo no deseado.</p>
        </div>
      ) : (
        <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-4 p-6 sm:p-8`}>
          <p className="text-secundario">Estos datos salen en los documentos que usted entrega a sus pacientes. Los puede cambiar después en Preferencias, que está en el menú con el nombre de la clínica.</p>
          <Campo etiqueta="Nombre de la clínica" required maxLength={120} value={datos.nombre} onChange={poner('nombre')} />
          <Campo etiqueta="Teléfonos de contacto" maxLength={60} autoComplete="tel" placeholder="Ej.: 2556-0000 / 8888-0000" value={datos.telefono} onChange={poner('telefono')} />
          <Campo etiqueta="Dirección" maxLength={250} autoComplete="street-address" value={datos.direccion} onChange={poner('direccion')} />
          <Campo etiqueta="Correo de la clínica" type="email" maxLength={254} ayuda="Aquí le responden los pacientes cuando reciben el plan." value={datos.correo} onChange={poner('correo')} />
          <h2 className="mt-4 text-xl font-semibold">Primer doctor</h2>
          <Campo etiqueta="Nombre del doctor" required maxLength={120} autoComplete="name" value={datos.doctorNombre} onChange={poner('doctorNombre')} />
          <Campo etiqueta="Correo del doctor" type="email" required maxLength={254} autoComplete="email" ayuda="Aquí llega la invitación para elegir su contraseña." value={datos.doctorCorreo} onChange={poner('doctorCorreo')} />
          <Campo etiqueta="Código del Colegio (opcional)" maxLength={40} value={datos.codigoColegio} onChange={poner('codigoColegio')} />
          {problema && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{problema}</p>}
          <button className={`${botonPrincipal} mt-2 h-12`} disabled={enviando}>{enviando ? 'Creando…' : 'Crear mi clínica'}</button>
        </form>
      )}
      <PiePagina />
    </main>
  )
}
