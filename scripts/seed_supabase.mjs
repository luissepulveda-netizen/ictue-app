// Sube data/seed.json (histórico normalizado) a un proyecto Supabase ya creado
// con el esquema de supabase/schema.sql ya aplicado.
//
// Uso:
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed_supabase.mjs
//
// Usa la service_role key (no la anon) porque hace bulk upsert saltándose RLS
// desde un script de servidor, nunca desde el navegador.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Faltan SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY en el entorno.')
  process.exit(1)
}

const seed = JSON.parse(readFileSync(path.join(__dirname, '..', 'data', 'seed.json'), 'utf-8'))

function headers(extra = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  }
}

async function rest(pathAndQuery, options) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, options)
  const texto = await res.text()
  if (!res.ok) {
    throw new Error(`${options.method ?? 'GET'} ${pathAndQuery} -> ${res.status}: ${texto}`)
  }
  return texto ? JSON.parse(texto) : []
}

function chunk(arr, size) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

async function main() {
  console.log(`Reuniones a procesar: ${seed.length}`)

  // 1. Áreas de servicio -> mapa nombre -> id
  const areas = await rest('areas_servicio?select=id,nombre', { headers: headers() })
  const areaIdPorNombre = new Map(areas.map((a) => [a.nombre, a.id]))
  console.log(`Áreas encontradas: ${areas.length}`)

  // 2. Upsert de reuniones en lotes, devolviendo id + clave natural
  const reunionIdPorClave = new Map() // "fecha|hora|seccion" -> id
  const lotesReuniones = chunk(seed, 200)
  for (const [i, lote] of lotesReuniones.entries()) {
    const payload = lote.map((r) => ({
      fecha: r.fecha,
      hora: r.hora,
      seccion: r.seccion,
      expositor: r.expositor,
      observaciones: r.observaciones,
    }))
    const data = await rest('reuniones?on_conflict=fecha,hora,seccion', {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify(payload),
    })
    for (const row of data) {
      reunionIdPorClave.set(`${row.fecha}|${row.hora}|${row.seccion}`, row.id)
    }
    console.log(`Reuniones lote ${i + 1}/${lotesReuniones.length} (${data.length} filas)`)
  }

  // 3. Upsert de asistencia (reunion_id x area_id)
  const filasAsistencia = []
  for (const r of seed) {
    const reunionId = reunionIdPorClave.get(`${r.fecha}|${r.hora}|${r.seccion}`)
    if (!reunionId) {
      console.warn(`No se encontró reunion_id para ${r.fecha} ${r.hora} sección ${r.seccion}`)
      continue
    }
    for (const a of r.areas) {
      const areaId = areaIdPorNombre.get(a.area)
      if (!areaId) {
        console.warn(`Área desconocida en catálogo: "${a.area}"`)
        continue
      }
      filasAsistencia.push({
        reunion_id: reunionId,
        area_id: areaId,
        cantidad: a.cantidad,
        observaciones: a.observaciones,
      })
    }
  }

  console.log(`Filas de asistencia a insertar: ${filasAsistencia.length}`)
  const lotesAsistencia = chunk(filasAsistencia, 500)
  for (const [i, lote] of lotesAsistencia.entries()) {
    await rest('asistencia?on_conflict=reunion_id,area_id', {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates' }),
      body: JSON.stringify(lote),
    })
    console.log(`Asistencia lote ${i + 1}/${lotesAsistencia.length} (${lote.length} filas)`)
  }

  console.log('Listo ✔')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
