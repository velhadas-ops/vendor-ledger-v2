import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, utimes, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalScanCache } from "../scripts/local-scan.mjs";
import { createCompanionServer } from "../scripts/companion-server.mjs";

function savedScan(price = 1000) {
  const cbor = Buffer.from([
    0xa1, 0x43, 0x31, 0x32, 0x33, 0xa3,
    0x41, 0x6d, 0x19, price >> 8, price & 255,
    0x41, 0x68, 0xa1, 0x44, 0x32, 0x35, 0x32, 0x39, 0x19, 0x03, 0xe8,
    0x41, 0x61, 0xa1, 0x44, 0x32, 0x35, 0x32, 0x39, 0x05
  ]);
  return Buffer.concat([
    Buffer.from('AUCTIONATOR_PRICE_DATABASE = {\n["PvP Horde"] = {\n"'),
    cbor,
    Buffer.from('",\n["serialized"] = true,\n},\n}')
  ]);
}

test("finds the newest valid saved scan and refreshes after WoW writes it", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "vendor-ledger-"));
  assert.equal(path.dirname(root), tmpdir());
  const older = path.join(root, "real-account", "SavedVariables", "Auctionator.lua");
  const newerInvalid = path.join(root, "empty-account", "SavedVariables", "Auctionator.lua");
  try {
    await mkdir(path.dirname(older), { recursive: true });
    await mkdir(path.dirname(newerInvalid), { recursive: true });
    await writeFile(older, savedScan(1000));
    await writeFile(newerInvalid, "AUCTIONATOR_PRICE_DATABASE = {}");
    await utimes(older, new Date(2026, 11, 4, 12), new Date(2026, 11, 4, 12));
    await utimes(newerInvalid, new Date(2026, 11, 4, 13), new Date(2026, 11, 4, 13));
    const cache = new LocalScanCache([root]);
    const first = await cache.snapshot();
    assert.equal(first.available, true);
    assert.equal(first.latestCount, 1);
    assert.equal(first.prices[0][1].price, 1000);

    await writeFile(older, savedScan(2000));
    await utimes(older, new Date(2026, 11, 4, 14), new Date(2026, 11, 4, 14));
    const updated = await cache.snapshot();
    assert.equal(updated.prices[0][1].price, 2000);
    assert.notEqual(updated.version, first.version);

    const hostedOrigin = "https://vendor-ledger.vercel.app";
    const server = createCompanionServer(cache, hostedOrigin);
    try {
      await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
      const url = `http://127.0.0.1:${server.address().port}/api/local-scan`;
      const response = await fetch(url);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).prices[0][1].price, 2000);
      assert.equal((await fetch(url, { headers: { "If-None-Match": `"${updated.version}"` } })).status, 304);
      assert.equal((await fetch(`${url}?version=${updated.version}`)).status, 304);
      const hosted = await fetch(url, { headers: { Origin: hostedOrigin } });
      assert.equal(hosted.status, 200);
      assert.equal(hosted.headers.get("access-control-allow-origin"), hostedOrigin);
      const preflight = await fetch(url, { method: "OPTIONS", headers: { Origin: hostedOrigin } });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), hostedOrigin);
      assert.equal((await fetch(url, { headers: { Origin: "https://example.invalid" } })).status, 403);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
