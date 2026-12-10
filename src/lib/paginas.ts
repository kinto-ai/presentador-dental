/** Supabase devuelve como máximo 1000 filas por consulta: se pide por páginas hasta que una venga incompleta. El orden de la consulta debe ser estable (termina en id). */
export async function traerTodas<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>, tamano = 1000): Promise<{ data: T[] | null; error: unknown }> {
  const todas: T[] = []
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await pagina(desde, desde + tamano - 1)
    if (error || !data) return { data: null, error: error ?? true }
    todas.push(...data)
    if (data.length < tamano) return { data: todas, error: null }
  }
}
