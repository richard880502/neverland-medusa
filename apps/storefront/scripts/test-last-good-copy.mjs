// Run: node apps/storefront/scripts/test-last-good-copy.mjs
import assert from "node:assert/strict"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { fileCopyStore } from "../src/lib/plasmic/file-copy-store.ts"
import { withLastGoodCopy } from "../src/lib/plasmic/last-good-copy.ts"

const RULES = { waitMs: 40, waitWithoutCopyMs: 80, retryAfterMs: 120 }
const site = (version) => ({ version, body: `layout ${version}` })
const up = (version) => () => Promise.resolve(site(version))
const down = () => Promise.reject(new Error("connect timeout"))
const hanging = () => new Promise(() => {})

// Disk writes run in the background; wait for them before deleting the folder
const pending = []

/** A fake server whose answer can be swapped, wired to a real file on disk */
const setup = (dir) => {
  const server = { answer: up("v1"), asked: 0 }
  const failures = []
  const writes = []
  const store = fileCopyStore(path.join(dir, "sub", "copy.json"))
  const get = withLastGoodCopy({
    load: () => {
      server.asked++
      return server.answer()
    },
    versionOf: (data) => data.version,
    store: {
      read: store.read,
      write: (data) => {
        const done = store.write(data)
        writes.push(done)
        pending.push(done)
        return done
      },
    },
    rules: RULES,
    onFailure: (_error, hasCopy) => failures.push(hasCopy),
  })
  return { server, failures, writes, get }
}

const timed = async (work) => {
  const start = performance.now()
  return { result: await work(), ms: performance.now() - start }
}

const t = async (name, run) => {
  const dir = await mkdtemp(path.join(tmpdir(), "last-good-copy-"))
  try {
    await run(dir)
    console.log("ok  ", name)
  } finally {
    await Promise.all(pending)
    await rm(dir, { recursive: true })
  }
}

await t(
  "returns the newest version and saves each version once",
  async (dir) => {
    const { server, writes, get } = setup(dir)
    await get()
    await get()
    server.answer = up("v2")
    assert.deepEqual(await get(), site("v2"))
    await Promise.all(writes)
    assert.equal(writes.length, 2)
    assert.deepEqual(await readdir(path.join(dir, "sub")), ["copy.json"])
  }
)

await t("a refused connection returns the last good copy", async (dir) => {
  const { server, failures, get } = setup(dir)
  await get()
  server.answer = down
  assert.deepEqual(await get(), site("v1"))
  assert.deepEqual(failures, [true])
})

await t("a hanging server costs one short wait, then nothing", async (dir) => {
  const { server, get } = setup(dir)
  await get()
  server.answer = hanging
  const first = await timed(get)
  assert.ok(first.ms >= RULES.waitMs - 5 && first.ms < RULES.waitMs + 40)
  const asked = server.asked
  const second = await timed(get)
  assert.deepEqual(second.result, site("v1"))
  assert.ok(second.ms < 15)
  assert.equal(server.asked, asked)
})

await t("the copy survives a restart", async (dir) => {
  const before = setup(dir)
  await before.get()
  await Promise.all(before.writes)
  const after = setup(dir)
  after.server.answer = down
  assert.deepEqual(await after.get(), site("v1"))
  assert.deepEqual(after.failures, [true])
})

await t("no copy: waits longer, then returns null", async (dir) => {
  const { server, failures, get } = setup(dir)
  server.answer = hanging
  const { result, ms } = await timed(get)
  assert.equal(result, null)
  assert.ok(ms >= RULES.waitWithoutCopyMs - 5)
  assert.deepEqual(failures, [false])
})

await t(
  "asks again after the pause and picks up the new version",
  async (dir) => {
    const { server, get } = setup(dir)
    await get()
    server.answer = down
    await get()
    server.answer = up("v2")
    assert.deepEqual(await get(), site("v1"))
    await sleep(RULES.retryAfterMs + 10)
    assert.deepEqual(await get(), site("v2"))
  }
)

await t(
  "an answer that arrives late is kept and ends the pause",
  async (dir) => {
    const { server, get } = setup(dir)
    await get()
    server.answer = () => sleep(RULES.waitMs + 20).then(() => site("v2"))
    assert.deepEqual(await get(), site("v1"))
    await sleep(40)
    server.answer = up("v3")
    assert.deepEqual(await get(), site("v3"))
  }
)

await t("a damaged file is ignored", async (dir) => {
  await mkdir(path.join(dir, "sub"))
  await writeFile(path.join(dir, "sub", "copy.json"), '{"version":')
  const { server, get } = setup(dir)
  server.answer = down
  assert.equal(await get(), null)
})
