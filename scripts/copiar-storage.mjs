// Copia todos los archivos de Supabase Storage de un proyecto a otro.
// Uso (con las claves service_role de cada proyecto):
//   OLD_URL=... OLD_KEY=... NEW_URL=... NEW_KEY=... node scripts/copiar-storage.mjs
import { createClient } from '@supabase/supabase-js'

const { OLD_URL, OLD_KEY, NEW_URL, NEW_KEY } = process.env
if (!OLD_URL || !OLD_KEY || !NEW_URL || !NEW_KEY) {
  console.error('Faltan variables: OLD_URL, OLD_KEY, NEW_URL, NEW_KEY')
  process.exit(1)
}

const viejo = createClient(OLD_URL, OLD_KEY, { auth: { persistSession: false } })
const nuevo = createClient(NEW_URL, NEW_KEY, { auth: { persistSession: false } })

async function listarTodo(bucket, carpeta = '') {
  const archivos = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await viejo.storage.from(bucket).list(carpeta, { limit: 1000, offset })
    if (error) throw new Error(`Listando ${bucket}/${carpeta}: ${error.message}`)
    for (const item of data) {
      const ruta = carpeta ? `${carpeta}/${item.name}` : item.name
      if (item.id === null) archivos.push(...(await listarTodo(bucket, ruta)))
      else archivos.push({ ruta, tipo: item.metadata?.mimetype })
    }
    if (data.length < 1000) return archivos
  }
}

const { data: buckets, error: eBuckets } = await viejo.storage.listBuckets()
if (eBuckets) throw new Error(`Listando buckets: ${eBuckets.message}`)

let copiados = 0
let fallidos = 0
for (const b of buckets) {
  const { error: eCrear } = await nuevo.storage.createBucket(b.id, { public: b.public })
  if (eCrear && !/already exists/i.test(eCrear.message)) {
    throw new Error(`Creando bucket ${b.id}: ${eCrear.message}`)
  }

  const archivos = await listarTodo(b.id)
  console.log(`Bucket "${b.id}": ${archivos.length} archivos`)

  for (const { ruta, tipo } of archivos) {
    const { data: blob, error: eBajar } = await viejo.storage.from(b.id).download(ruta)
    if (eBajar) { console.error(`  ✗ ${ruta}: ${eBajar.message}`); fallidos++; continue }
    const { error: eSubir } = await nuevo.storage
      .from(b.id)
      .upload(ruta, blob, { upsert: true, contentType: tipo ?? blob.type })
    if (eSubir) { console.error(`  ✗ ${ruta}: ${eSubir.message}`); fallidos++; continue }
    copiados++
  }
}

console.log(`Listo: ${copiados} copiados, ${fallidos} con error.`)
process.exit(fallidos ? 1 : 0)
