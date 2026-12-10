import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, llegada, enlaceToken } from './lib/supabase'
import { claveValida } from './lib/invitacion'
import { PerfilContexto, type Perfil } from './sesion'
import { anchoPagina, Avisos, botonPrincipal, campo, PantallaConError, PiePagina, tarjeta } from './ui'
import { hayFallos, MENSAJE_SALIR } from './lib/guardado'
import { fijarPreferenciasDePresentacion } from './lib/preferencias'
import { rutaConocida, seccionClinica } from './lib/rutas'
import { Encabezado } from './encabezado'
import { Panel } from './pages/inicio/Panel'
// Con la entrada, no diferidas: las abre el paciente o la clínica nueva desde un enlace y pesan ~2 kB cada una.
import { PresupuestoPublico } from './pages/publico/Presupuesto'
import { Alta } from './pages/alta/Alta'
// Al entrar solo hace falta el tablero (Panel): el resto de las pantallas se baja al abrirlas, igual que el plan.
const Catalogo = lazy(() => import('./pages/catalogo/Catalogo').then((m) => ({ default: m.Catalogo })))
const Valores = lazy(() => import('./pages/valores/Valores').then((m) => ({ default: m.Valores })))
const Descripciones = lazy(() => import('./pages/catalogo/Secciones').then((m) => ({ default: m.Descripciones })))
const Documentos = lazy(() => import('./pages/catalogo/Secciones').then((m) => ({ default: m.Documentos })))
const Preferencias = lazy(() => import('./pages/catalogo/Secciones').then((m) => ({ default: m.Preferencias })))
const SinPermiso = lazy(() => import('./pages/catalogo/Secciones').then((m) => ({ default: m.SinPermiso })))
const UsuariosPantalla = lazy(() => import('./pages/catalogo/Secciones').then((m) => ({ default: m.UsuariosPantalla })))
const Pacientes = lazy(() => import('./pages/pacientes/Pacientes').then((m) => ({ default: m.Pacientes })))
const Consentimiento = lazy(() => import('./pages/pacientes/Consentimiento').then((m) => ({ default: m.Consentimiento })))
const TodosLosPlanes = lazy(() => import('./pages/plan/TodosLosPlanes').then((m) => ({ default: m.TodosLosPlanes })))
const CrearPlan = lazy(() => import('./pages/plan/CrearPlan').then((m) => ({ default: m.CrearPlan })))
// El odontograma pesa mucho más que el resto de la app: solo se baja al abrir un plan.
const Diagnostico = lazy(() => import('./pages/plan/Diagnostico').then((m) => ({ default: m.Diagnostico })))
const Plan = lazy(() => import('./pages/plan/Plan').then((m) => ({ default: m.PlanPantalla })))
// El documento trae la librería del PDF (más de 1 MB): solo se baja al abrir ese paso.
const Documento = lazy(() => import('./pages/plan/Documento').then((m) => ({ default: m.DocumentoPantalla })))

/** Estado de carga legible: sobre la hoja (texto oscuro) o directo sobre la foto (`sobreFoto`, texto blanco). */
const Cargando = ({ sobreFoto = false }: { sobreFoto?: boolean }) => <p role="status" className={sobreFoto ? 'sobre-foto text-secundario' : 'text-secundario'}>Cargando…</p>

function PantallaPlan({ id, paso }: { id: string; paso?: string }) {
  return (
    <PantallaConError key={id}>
      <Suspense fallback={<Cargando sobreFoto={paso === 'plan'} />}>{paso === 'plan' ? <Plan key={id} planId={id} /> : paso === 'documento' ? <Documento key={id} planId={id} /> : <Diagnostico key={id} planId={id} />}</Suspense>
    </PantallaConError>
  )
}

function mensajeDeError(mensaje: string) {
  return /invalid login credentials/i.test(mensaje) ? 'Correo o contraseña incorrectos.' : 'No se pudo ingresar. Revise la conexión e intente de nuevo.'
}

const ENLACE_VENCIDO = 'El enlace ya venció o ya se usó. Toque "¿Olvidó su contraseña?" para recibir uno nuevo.'

/** Llegada por el enlace del correo (?token_hash=...): el botón evita que un lector de correo gaste el enlace de un solo uso al abrirlo. */
function ContinuarEnlace({ enlace, onListo, onFallo }: { enlace: NonNullable<typeof enlaceToken>; onListo: () => void; onFallo: () => void }) {
  const [verificando, setVerificando] = useState(false)
  const [error, setError] = useState('')
  // La dirección se limpia en cuanto se toca Continuar, salga bien o mal: el enlace ya no sirve para un segundo intento.
  const limpiar = () => window.history.replaceState(null, '', window.location.pathname + window.location.hash)

  async function continuar() {
    setVerificando(true)
    setError('')
    const { error } = await supabase.auth.verifyOtp({ token_hash: enlace.tokenHash, type: enlace.tipo })
    limpiar()
    if (error) { setVerificando(false); return setError(ENLACE_VENCIDO) }
    onListo()
  }

  return (
    <main className="fundido sobre-foto mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-12">
      <p className="mb-6 text-lg font-bold tracking-[-0.01em]">Presentador Dental</p>
      <div className={`${tarjeta} p-6 sm:p-8`}>
        <h1 className="mb-2 text-3xl font-semibold leading-tight">{enlace.tipo === 'invite' ? 'Le damos la bienvenida' : 'Contraseña nueva'}</h1>
        <p className="mb-8 text-secundario">{enlace.tipo === 'invite' ? 'Toque Continuar para elegir su contraseña y entrar.' : 'Toque Continuar para elegir su contraseña nueva.'}</p>
        {error && <p role="alert" className="mb-4 rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
        {error
          ? <button className={`${botonPrincipal} h-12`} onClick={onFallo}>Ir a ingresar</button>
          : <button className={`${botonPrincipal} h-12`} onClick={continuar} disabled={verificando}>{verificando ? 'Un momento…' : 'Continuar'}</button>}
      </div>
      <PiePagina />
    </main>
  )
}

function Ingreso() {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState(llegada === 'vencida' ? ENLACE_VENCIDO : '')
  const [entrando, setEntrando] = useState(false)
  const [aviso, setAviso] = useState('')

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setEntrando(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave })
    if (error) setError(mensajeDeError(error.message))
    setEntrando(false)
  }

  // Siempre el mismo mensaje, exista o no el correo: no se revela quién tiene cuenta. El enlace lleva a elegir una contraseña nueva.
  async function olvide() {
    if (!/^\S+@\S+\.\S+$/.test(correo.trim())) return setError('Escriba su correo arriba y toque de nuevo "¿Olvidó su contraseña?".')
    setError('')
    await supabase.auth.resetPasswordForEmail(correo.trim(), { redirectTo: window.location.origin }).catch(() => null)
    setAviso('Si ese correo tiene una cuenta, le enviamos un enlace para elegir una contraseña nueva. Revise su bandeja.')
  }

  return (
    <main className="fundido sobre-foto mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-12">
      <p className="mb-6 text-lg font-bold tracking-[-0.01em]">Presentador Dental</p>
      <div className={`${tarjeta} p-6 sm:p-8`}>
        <h1 className="mb-8 text-3xl font-semibold leading-tight">Ingresar</h1>
        <form onSubmit={entrar} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Correo</span>
            <input className={campo} type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Contraseña</span>
            <input className={campo} type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
          </label>
          {error && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
          {aviso && <p role="status" className="rounded-[10px] bg-exito-fondo px-3 py-2 text-sm text-exito">{aviso}</p>}
          <button className={`${botonPrincipal} mt-2 h-12`} disabled={entrando}>{entrando ? 'Entrando…' : 'Entrar'}</button>
          <button type="button" className="self-center text-sm text-secundario underline" onClick={olvide}>¿Olvidó su contraseña?</button>
        </form>
      </div>
      <PiePagina />
    </main>
  )
}

/** Quien llegó por invitación o por "olvidé mi contraseña": ya tiene sesión pero no contraseña. La elige él mismo; nadie más la conoce. */
function ElegirClave({ onListo }: { onListo: () => void }) {
  const [clave, setClave] = useState('')
  const [repetida, setRepetida] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function guardarClave(e: FormEvent) {
    e.preventDefault()
    const problema = claveValida(clave) ?? (clave !== repetida ? 'Las dos contraseñas no coinciden.' : null)
    if (problema) return setError(problema)
    setGuardando(true)
    setError('')
    const { error } = await supabase.auth.updateUser({ password: clave })
    setGuardando(false)
    if (error) return setError(/weak|short|characters|least/i.test(error.message) ? 'Esa contraseña no se aceptó. Pruebe con una más larga.' : 'No se pudo guardar la contraseña. Revise la conexión e intente de nuevo.')
    onListo()
  }

  return (
    <main className="fundido sobre-foto mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-12">
      <p className="mb-6 text-lg font-bold tracking-[-0.01em]">Presentador Dental</p>
      <div className={`${tarjeta} p-6 sm:p-8`}>
        <h1 className="mb-2 text-3xl font-semibold leading-tight">Elija su contraseña</h1>
        <p className="mb-8 text-secundario">Con ella va a ingresar de ahora en adelante. Solo usted la conoce.</p>
        <form onSubmit={guardarClave} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Contraseña nueva</span>
            <input className={campo} type="password" autoComplete="new-password" required value={clave} onChange={(e) => { setClave(e.target.value); setError('') }} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Repita la contraseña</span>
            <input className={campo} type="password" autoComplete="new-password" required value={repetida} onChange={(e) => { setRepetida(e.target.value); setError('') }} />
          </label>
          {error && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
          <button className={`${botonPrincipal} mt-2 h-12`} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar y entrar'}</button>
        </form>
      </div>
      <PiePagina />
    </main>
  )
}

/** Ruta tomada del # de la dirección: "#/pacientes/123" -> ["pacientes", "123"]. Sin librería de rutas: son pocas pantallas. */
function useRuta() {
  const leer = () => {
    const r = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
    if (rutaConocida(r)) return r
    window.history.replaceState(null, '', '#/') // dirección vieja o desconocida: el tablero, sin sumar una entrada al historial
    return []
  }
  const [ruta, setRuta] = useState(leer)
  const actual = useRef(window.location.hash)
  useEffect(() => {
    const alCambiar = () => {
      // Con un guardado fallido lo escrito solo está en la pantalla: se pregunta antes de irse (menú, enlaces y "atrás" pasan por aquí).
      if (hayFallos() && !window.confirm(MENSAJE_SALIR)) { window.history.replaceState(null, '', actual.current || '#/'); return }
      setRuta(leer())
      actual.current = window.location.hash
      window.scrollTo(0, 0)
    }
    const alCerrar = (e: BeforeUnloadEvent) => { if (hayFallos()) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('hashchange', alCambiar)
    window.addEventListener('beforeunload', alCerrar)
    return () => { window.removeEventListener('hashchange', alCambiar); window.removeEventListener('beforeunload', alCerrar) }
  }, [])
  return ruta
}

// Accesos del tablero (trazo de 1,9 en 24x24). «Crear plan» no está aquí: ya es el botón del panel de cifras y de la barra lateral.
const TARJETAS = [
  { href: '#/pacientes', titulo: 'Pacientes', texto: 'Fichas, planes y consentimientos de cada paciente.', d: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19v-1a4 4 0 0 0-3-3.85M15.5 3.2a3.5 3.5 0 0 1 0 6.6' },
  { href: '#/planes', titulo: 'Planes', texto: 'Todos los planes y en qué estado está cada uno.', d: 'M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 5H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2M9 12h6M9 16h4' },
  { href: '#/documentos', titulo: 'Documentos', texto: 'Los anexos que se suman al documento del paciente.', d: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7l-4-4zM14 3v4h4M9 13h6M9 17h6' },
  { href: '#/valores', titulo: 'Valores', texto: 'Los precios de cada tratamiento.', d: 'M12 3v18M16.5 7.5c-.6-1.2-2.2-2-4.5-2-2.6 0-4.5 1.1-4.5 3s1.6 2.7 4.5 3.3c3 .6 4.5 1.5 4.5 3.4s-1.9 3.3-4.5 3.3c-2.5 0-4.2-.9-4.8-2.3' },
]

const saludo = (hora: number) => (hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches')

// Tablero: saludo, cartel y franja sobre la foto (texto blanco) y, en la hoja, las listas y los accesos al pie. Deja libre el diente de la foto.
function Inicio({ perfil }: { perfil: Perfil }) {
  const accesos = (
    <nav aria-label="Accesos" className="grid grid-cols-[repeat(auto-fit,minmax(min(15rem,100%),1fr))] gap-2 border-t border-linea pt-3">
      {TARJETAS.map((t) => (
        <a key={t.href} href={t.href} className="flex min-h-[44px] gap-3 rounded-[14px] px-5 py-3.5 transition duration-100 hover:bg-texto/[0.04]">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="mt-px flex-none text-secundario"><path d={t.d} /></svg>
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">{t.titulo}</span>
            <span className="text-[13px] leading-[18px] text-terciario">{t.texto}</span>
          </span>
        </a>
      ))}
    </nav>
  )
  return (
    <Panel accesos={accesos} saludo={(
      <div>
        <h1 style={{ letterSpacing: '-0.012em' }} className="text-[clamp(2rem,6vw,2.75rem)] font-semibold leading-[1.09]">{saludo(new Date().getHours())}{perfil.nombre ? `, ${perfil.nombre}` : ''}</h1>
        <p className="mt-2 text-[17px] leading-6 text-white/78">{perfil.clinicaNombre}</p>
      </div>
    )} />
  )
}

function Pantalla({ perfil, ruta }: { perfil: Perfil; ruta: string[] }) {
  const [seccion, id, accion] = ruta
  const clinica = seccionClinica(seccion, perfil.rol)
  if (clinica === 'documentos') return <Documentos />
  if (clinica === 'tratamientos') return <Catalogo />
  // Preferencias es una ventana: se abre sobre el tablero (#/preferencias) y al cerrarse vuelve a #/.
  if (clinica === 'preferencias') return <><Inicio perfil={perfil} /><Preferencias /></>
  if (clinica === 'usuarios') return <UsuariosPantalla />
  if (clinica === 'sin-permiso') return <SinPermiso />
  if (clinica === 'descripciones') return <Descripciones />
  if (seccion === 'pacientes' && id && accion === 'consentimiento') return <Consentimiento pacienteId={id} />
  if (seccion === 'pacientes') return <Pacientes pacienteId={id} />
  if (seccion === 'valores') return <Valores />
  // «nuevo» no es un id de plan: es el asistente. El paciente, si viene de su ficha, va en el tercer tramo.
  if (seccion === 'planes' && id === 'nuevo') return <CrearPlan pacienteInicial={accion} />
  if (seccion === 'planes' && !id) return <TodosLosPlanes />
  if (seccion === 'planes' && id) return <PantallaPlan id={id} paso={accion} />
  return <Inicio perfil={perfil} />
}

function Aplicacion({ session }: { session: Session }) {
  // undefined = cargando; null = sin membresía vigente; 'error' = la consulta falló
  const [perfil, setPerfil] = useState<Perfil | null | 'error' | undefined>(undefined)
  const ruta = useRuta()

  useEffect(() => {
    supabase.from('miembros').select('nombre, rol, clinica_id, clinicas(nombre, nomenclatura, moneda)').eq('user_id', session.user.id).is('borrado_en', null).limit(1).maybeSingle()
      .then(({ data, error }) => {
        const d = data as { nombre: string | null; rol: string; clinica_id: string; clinicas: { nombre: string; nomenclatura: string; moneda: string } | null } | null
        // La numeración de los dientes y la moneda de la clínica valen para toda la pantalla desde el primer dibujo (preferencias.ts).
        fijarPreferenciasDePresentacion(d?.clinicas)
        setPerfil(error ? 'error' : d ? { userId: session.user.id, nombre: d.nombre, rol: d.rol, clinicaId: d.clinica_id, clinicaNombre: d.clinicas?.nombre ?? '' } : null)
      })
  }, [session.user.id])

  // Un solo ancho para el renglón de arriba, la hoja y la barra de abajo (anchoPagina en ui.tsx): los bordes coinciden y no hay salto al abrir un plan (que pide tres columnas).
  const tablero = ruta.length === 0 || ruta[0] === 'preferencias'
  // El Plan (paso 2) arma su propia hoja: solo la columna de etapas va sobre ella; el resumen flota en vidrio a la derecha, fuera de la hoja.
  const sinHoja = tablero || (ruta[0] === 'planes' && !!ruta[1] && ruta[1] !== 'nuevo' && ruta[2] === 'plan')
  const pantalla = perfil && perfil !== 'error' && (
    <PerfilContexto.Provider value={perfil}><PantallaConError><Suspense fallback={<Cargando sobreFoto={sinHoja} />}><Pantalla perfil={perfil} ruta={ruta} /></Suspense></PantallaConError></PerfilContexto.Provider>
  )
  return (
    <div>
      <div id="contenido" className={`mx-auto ${anchoPagina} print:max-w-none print:p-0`}>
        <Encabezado perfil={perfil} ruta={ruta} />
        <main className="fundido pb-12 pt-3 sm:pt-4 print:p-0">
          {perfil === 'error' ? (
            <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos conectar. Revise su internet e intente de nuevo.</p>
          ) : perfil === null ? (
            <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">Su usuario no tiene una clínica asignada. Comuníquese con el doctor.</p>
          ) : perfil === undefined ? <Cargando sobreFoto /> : sinHoja ? pantalla : <div className="hoja">{pantalla}</div>}
        </main>
        <PiePagina />
      </div>
      <Avisos />
    </div>
  )
}

/** Páginas que abre alguien sin sesión (alta de una clínica): fondo neutro y sólido, sin la foto de la app (la misma clase que usa la página del paciente). */
function FondoNeutro({ children }: { children: ReactNode }) {
  useEffect(() => { document.body.classList.add('publica'); return () => document.body.classList.remove('publica') }, [])
  return children
}

/** El enlace del paciente (/p/:token) se abre sin sesión: ni siquiera se consulta si hay una. */
const rutaPublica = () => /^\/p(\/|$)/.test(window.location.pathname) ? (window.location.pathname.split('/')[2] ?? '') : null

/** El enlace de alta de una clínica nueva (/alta/:código) también se abre sin sesión. */
const rutaAlta = () => /^\/alta(\/|$)/.test(window.location.pathname) ? (window.location.pathname.split('/')[2] ?? '') : null

export function App() {
  const publica = rutaPublica()
  const alta = rutaAlta()
  return publica !== null ? <PresupuestoPublico token={publica} /> : alta !== null ? <FondoNeutro><Alta token={alta} /></FondoNeutro> : <AppConSesion />
}

function AppConSesion() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [eligiendoClave, setEligiendoClave] = useState(llegada === 'invitacion')
  const [pendiente, setPendiente] = useState(enlaceToken) // enlace nuevo del correo sin verificar todavía

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return null
  if (pendiente) return <ContinuarEnlace enlace={pendiente} onListo={() => { setEligiendoClave(true); setPendiente(null) }} onFallo={() => setPendiente(null)} />
  if (session && eligiendoClave) return <ElegirClave onListo={() => setEligiendoClave(false)} />
  return session ? <Aplicacion session={session} /> : <Ingreso />
}
