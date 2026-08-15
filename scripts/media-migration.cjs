#!/usr/bin/env node

/* Safe, resumable Medusa product-media migration: plan -> stage -> apply -> verify. */

const fs = require("node:fs")
const path = require("node:path")
const crypto = require("node:crypto")
const { Pool } = require("pg")
const { S3Client, PutObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3")
const dotenv = require("dotenv")

const projectRoot = path.resolve(__dirname, "..")
dotenv.config({ path: path.join(projectRoot, "apps/backend/.env") })

const command = process.argv[2] || "plan"
const flags = Object.fromEntries(
  process.argv.slice(3).map((arg) => {
    const [key, ...value] = arg.replace(/^--/, "").split("=")
    return [key, value.length ? value.join("=") : true]
  })
)

const required = (name) => {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

const isProduction = process.env.NODE_ENV === "production"
const configured = (name, localFallback) => {
  const value = process.env[name] || (isProduction ? undefined : localFallback)
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

const databaseUrl = required("DATABASE_URL")
const endpoint = configured("S3_ENDPOINT", "http://localhost:9002")
const bucket = configured("S3_BUCKET", "neverland-products")
const publicBaseUrl = configured(
  "S3_FILE_URL",
  "http://localhost:9002/neverland-products"
).replace(/\/$/, "")
const allowedHosts = new Set(
  String(flags["allow-host"] || "neverland-shop.com")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
)
const manifestDir = path.join(projectRoot, "var/media-migrations")
const manifestPath = flags.manifest
  ? path.resolve(String(flags.manifest))
  : path.join(
      manifestDir,
      `media-migration-${new Date().toISOString().replace(/[:.]/g, "-")}.json`
    )

const pool = new Pool({ connectionString: databaseUrl, max: 3 })
const s3 = new S3Client({
  endpoint,
  region: process.env.S3_REGION || "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: configured("S3_ACCESS_KEY_ID", "neverland-local"),
    secretAccessKey: configured("S3_SECRET_ACCESS_KEY", "neverland-local-minio-2026"),
  },
})

const saveManifest = (manifest, destination = manifestPath) => {
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  const temporary = `${destination}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(temporary, destination)
}

const loadManifest = () => {
  if (!flags.manifest) {
    throw new Error(`--manifest=/absolute/path/to/manifest.json is required for ${command}`)
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"))
}

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex")

const extensionFrom = (sourceUrl, contentType) => {
  const ext = path.extname(new URL(sourceUrl).pathname).toLowerCase().replace(/[^.a-z0-9]/g, "")
  if (ext && ext.length <= 8) return ext
  return {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
    "image/svg+xml": ".svg",
  }[contentType] || ".bin"
}

const download = async (sourceUrl, attempts = 3) => {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(sourceUrl, {
        signal: AbortSignal.timeout(30000),
        headers: { "user-agent": "Neverland-Media-Migrator/1.0" },
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const contentType = (response.headers.get("content-type") || "application/octet-stream")
        .split(";")[0]
        .trim()
      if (!contentType.startsWith("image/")) throw new Error(`Unexpected content type ${contentType}`)
      return { body: Buffer.from(await response.arrayBuffer()), contentType }
    } catch (error) {
      lastError = error
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, attempt * 500))
    }
  }
  throw new Error(`Download failed after ${attempts} attempts: ${lastError.message}`)
}

const headAndVerify = async (entry) => {
  const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: entry.key }))
  const actualSize = Number(head.ContentLength)
  const actualHash = head.Metadata?.sha256
  if (actualSize !== entry.size || actualHash !== entry.sha256) {
    throw new Error(
      `Object verification failed for ${entry.key}: expected ${entry.size}/${entry.sha256}, got ${actualSize}/${actualHash}`
    )
  }
}

const publicGetAndVerify = async (entry) => {
  const response = await fetch(entry.destination_url, {
    signal: AbortSignal.timeout(30000),
    headers: { "cache-control": "no-cache", "user-agent": "Neverland-Media-Verifier/1.0" },
  })
  if (!response.ok) throw new Error(`Public image returned HTTP ${response.status}: ${entry.destination_url}`)
  const body = Buffer.from(await response.arrayBuffer())
  const actualHash = sha256(body)
  if (body.length !== entry.size || actualHash !== entry.sha256) {
    throw new Error(
      `Public image verification failed for ${entry.destination_url}: expected ${entry.size}/${entry.sha256}, got ${body.length}/${actualHash}`
    )
  }
}

const plan = async () => {
  const result = await pool.query(`
    SELECT 'image' AS kind, id, url AS source_url
      FROM image WHERE deleted_at IS NULL AND url IS NOT NULL
    UNION ALL
    SELECT 'thumbnail' AS kind, id, thumbnail AS source_url
      FROM product WHERE deleted_at IS NULL AND thumbnail IS NOT NULL
    ORDER BY kind, id
  `)
  const records = []
  const skipped = { already_local: 0, disallowed_host: 0, invalid_url: 0 }
  for (const row of result.rows) {
    try {
      const url = new URL(row.source_url)
      if (row.source_url.startsWith(`${publicBaseUrl}/`)) skipped.already_local += 1
      else if (!allowedHosts.has(url.hostname.toLowerCase())) skipped.disallowed_host += 1
      else {
        records.push({
          kind: row.kind,
          id: row.id,
          source_url: row.source_url,
          destination_url: null,
          key: null,
          sha256: null,
          size: null,
          content_type: null,
          staged_at: null,
        })
      }
    } catch {
      skipped.invalid_url += 1
    }
  }
  const manifest = {
    version: 1,
    migration_id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    database: new URL(databaseUrl).pathname.replace(/^\//, ""),
    source_hosts: [...allowedHosts],
    destination: { endpoint, bucket, public_base_url: publicBaseUrl },
    state: "planned",
    skipped,
    records,
  }
  saveManifest(manifest)
  console.log(`Plan saved: ${manifestPath}`)
  console.log(`Candidates: ${records.length}; skipped: ${JSON.stringify(skipped)}`)
}

const stage = async () => {
  const manifest = loadManifest()
  const bySource = new Map()
  for (const record of manifest.records) {
    if (record.staged_at) bySource.set(record.source_url, record)
  }
  let completed = manifest.records.filter((record) => record.staged_at).length
  for (const record of manifest.records) {
    if (record.staged_at) {
      await headAndVerify(record)
      continue
    }
    const existing = bySource.get(record.source_url)
    if (existing) {
      Object.assign(record, {
        destination_url: existing.destination_url,
        key: existing.key,
        sha256: existing.sha256,
        size: existing.size,
        content_type: existing.content_type,
        staged_at: new Date().toISOString(),
      })
    } else {
      const { body, contentType } = await download(record.source_url)
      const digest = sha256(body)
      const key = `migrated/${digest.slice(0, 2)}/${digest}${extensionFrom(record.source_url, contentType)}`
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: "public, max-age=31536000, immutable",
          Metadata: { sha256: digest },
        })
      )
      Object.assign(record, {
        destination_url: `${publicBaseUrl}/${key}`,
        key,
        sha256: digest,
        size: body.length,
        content_type: contentType,
        staged_at: new Date().toISOString(),
      })
      await headAndVerify(record)
      bySource.set(record.source_url, record)
    }
    completed += 1
    manifest.state = "staging"
    saveManifest(manifest)
    console.log(`Staged ${completed}/${manifest.records.length}: ${record.id}`)
  }
  manifest.state = "staged"
  manifest.staged_at = new Date().toISOString()
  saveManifest(manifest)
  console.log(`Staging complete and verified: ${manifest.records.length} records`)
}

const apply = async () => {
  const manifest = loadManifest()
  if (manifest.state === "applying") {
    let originalCount = 0
    let destinationCount = 0
    for (const record of manifest.records) {
      const isImage = record.kind === "image"
      const table = isImage ? "image" : "product"
      const column = isImage ? "url" : "thumbnail"
      const result = await pool.query(`SELECT ${column} AS url FROM ${table} WHERE id = $1`, [record.id])
      if (result.rows[0]?.url === record.source_url) originalCount += 1
      if (result.rows[0]?.url === record.destination_url) destinationCount += 1
    }
    if (destinationCount === manifest.records.length) {
      manifest.state = "applied"
      manifest.applied_at ||= new Date().toISOString()
      saveManifest(manifest)
      console.log(`Recovered completed apply operation: ${destinationCount} database records`)
      return
    }
    if (originalCount === manifest.records.length) {
      manifest.state = "staged"
      saveManifest(manifest)
    } else {
      throw new Error(
        `Cannot recover interrupted apply: ${originalCount} original and ${destinationCount} destination URLs`
      )
    }
  }
  if (manifest.state !== "staged") throw new Error(`Manifest must be staged; current state: ${manifest.state}`)
  for (const record of manifest.records) await headAndVerify(record)
  manifest.state = "applying"
  manifest.applying_at = new Date().toISOString()
  saveManifest(manifest)
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    for (const record of manifest.records) {
      const isImage = record.kind === "image"
      const table = isImage ? "image" : "product"
      const column = isImage ? "url" : "thumbnail"
      const result = await client.query(
        `UPDATE ${table} SET ${column} = $1, updated_at = NOW() WHERE id = $2 AND ${column} = $3`,
        [record.destination_url, record.id, record.source_url]
      )
      if (result.rowCount !== 1) {
        throw new Error(`Concurrent change detected for ${record.kind} ${record.id}; no changes committed`)
      }
    }
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  manifest.state = "applied"
  manifest.applied_at = new Date().toISOString()
  saveManifest(manifest)
  console.log(`Applied atomically: ${manifest.records.length} database records`)
}

const verify = async () => {
  const manifest = loadManifest()
  let databaseMatches = 0
  for (const record of manifest.records) {
    await headAndVerify(record)
    await publicGetAndVerify(record)
    const isImage = record.kind === "image"
    const table = isImage ? "image" : "product"
    const column = isImage ? "url" : "thumbnail"
    const result = await pool.query(`SELECT ${column} AS url FROM ${table} WHERE id = $1`, [record.id])
    if (result.rows[0]?.url === record.destination_url) databaseMatches += 1
  }
  if (databaseMatches !== manifest.records.length) {
    throw new Error(`Database verification failed: ${databaseMatches}/${manifest.records.length} match`)
  }
  manifest.verified_at = new Date().toISOString()
  manifest.state = "verified"
  saveManifest(manifest)
  console.log(`Verified object checksums and database URLs: ${databaseMatches}/${manifest.records.length}`)
}

const rollback = async () => {
  const manifest = loadManifest()
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    for (const record of manifest.records) {
      const isImage = record.kind === "image"
      const table = isImage ? "image" : "product"
      const column = isImage ? "url" : "thumbnail"
      const result = await client.query(
        `UPDATE ${table} SET ${column} = $1, updated_at = NOW() WHERE id = $2 AND ${column} = $3`,
        [record.source_url, record.id, record.destination_url]
      )
      if (result.rowCount !== 1) {
        throw new Error(`Rollback conflict for ${record.kind} ${record.id}; no changes committed`)
      }
    }
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  manifest.state = "rolled_back"
  manifest.rolled_back_at = new Date().toISOString()
  saveManifest(manifest)
  console.log(`Rolled back atomically: ${manifest.records.length} database records`)
}

const commands = { plan, stage, apply, verify, rollback }
if (!commands[command]) {
  console.error("Usage: media-migration.cjs <plan|stage|apply|verify|rollback> [--manifest=PATH] [--allow-host=HOSTS]")
  process.exitCode = 2
} else {
  commands[command]()
    .catch((error) => {
      console.error(error.stack || error.message)
      process.exitCode = 1
    })
    .finally(() => pool.end())
}
