// Worker de Presentador Dental: pasa todo por acá (run_worker_first) para devolver 404 a un archivo que no existe; los archivos y las rutas de la app los sirve ASSETS. Más adelante sumará la API (PDF, envío, enlace público).
// CORREOS_URL (variable) y CORREOS_SECRETO (secreto) se ponen al publicar; acá solo se leen. Sin ellos el cron no hace nada.
interface Env { ASSETS: { fetch: (r: Request) => Promise<Response> }; CORREOS_URL?: string; CORREOS_SECRETO?: string }

export default {
  async fetch(request: Request, env: Env) {
    const { pathname } = new URL(request.url)
    const r = await env.ASSETS.fetch(request)
    // Un archivo con extensión que no existe es un 404 de verdad: si saliera la app (HTML) con 200, el navegador recibiría HTML donde esperaba código.
    if (/\.\w+$/.test(pathname) && !pathname.endsWith('.html') && (r.headers.get('content-type') ?? '').includes('text/html')) {
      return new Response('No encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' } })
    }
    return r
  },
  // Una vez al día (cron en wrangler.jsonc) llama a la función correos-clinica de Supabase, que manda el correo de "cómo crear el primer plan" a quien le toca.
  async scheduled(_evento: unknown, env: Env) {
    if (!env.CORREOS_URL || !env.CORREOS_SECRETO) return console.error('[correos] falta CORREOS_URL o CORREOS_SECRETO: no se llamó')
    // El secreto no puede viajar a una dirección sin https ni seguir una redirección a otro sitio.
    if (!env.CORREOS_URL.startsWith('https://')) return console.error('[correos] CORREOS_URL debe empezar con https://: no se llamó')
    try {
      const r = await fetch(env.CORREOS_URL, { method: 'POST', headers: { 'x-correos-secreto': env.CORREOS_SECRETO }, redirect: 'error', signal: AbortSignal.timeout(60_000) })
      console.log('[correos] correos-clinica respondió', r.status) // solo el código: la respuesta no se registra
    } catch (e) { console.error('[correos] la llamada falló:', (e as { name?: string })?.name) }
  },
}
