import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_MAX,
  ToolError,
  encodeSlots,
  extractBlobs,
  readSlotFiles,
  runCli,
  type Io,
} from "./tweak.ts";

function captureIo(): { io: Io; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    },
    out,
    err,
  };
}

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "tweak-test-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function binaryBytes(length: number, seed: number): Buffer {
  const bytes = Buffer.alloc(length);
  let state = seed;
  for (let i = 0; i < length; i++) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    bytes[i] = state & 0xff;
  }
  return bytes;
}

test("round trip: encode then decode gives the same bytes", async () => {
  await withTempDir(async (dir) => {
    const inputs = new Map<string, Buffer>([
      ["tweakdefs.lua", binaryBytes(300, 1)],
      ["tweakdefs2.lua", Buffer.from("-- caf\u00e9 \u00ff\u0000 plain lua\n", "utf8")],
      ["tweakunits.lua", binaryBytes(1000, 7)],
    ]);
    for (const [name, bytes] of inputs) {
      await writeFile(join(dir, name), bytes);
    }

    const slots = await readSlotFiles(dir);
    const { lines } = encodeSlots(slots, DEFAULT_MAX);
    const text = `${lines.join("\r\n")}\r\n`;
    const decoded = extractBlobs(text);

    assert.deepEqual(
      decoded.map((slot) => slot.key),
      ["tweakunits", "tweakdefs", "tweakdefs2"],
    );
    for (const slot of decoded) {
      const original = inputs.get(`${slot.key}.lua`);
      assert.ok(original !== undefined);
      assert.ok(slot.bytes.equals(original), `bytes differ for ${slot.key}`);
    }
  });
});

test("round trip through the CLI writes byte-exact files", async () => {
  await withTempDir(async (dir) => {
    const source = join(dir, "src");
    const decodedDir = join(dir, "decoded");
    const txt = join(dir, "tweaks.txt");
    await mkdir(source);
    const payload = binaryBytes(513, 42);
    await writeFile(join(source, "tweakdefs1.lua"), payload);

    const encodeRun = captureIo();
    assert.equal(await runCli(["encode", source, "-o", txt], encodeRun.io), 0);
    const decodeRun = captureIo();
    assert.equal(await runCli(["decode", txt, decodedDir], decodeRun.io), 0);

    const written = await readFile(join(decodedDir, "tweakdefs1.lua"));
    assert.ok(written.equals(payload));
  });
});

test("ordering: tweakunits before tweakdefs, tweakdefs2 before tweakdefs10", async () => {
  await withTempDir(async (dir) => {
    const names = [
      "tweakdefs10.lua",
      "tweakdefs2.lua",
      "tweakdefs.lua",
      "tweakunits3.lua",
      "tweakdefs1.lua",
      "tweakunits.lua",
      "tweakunits10.lua",
    ];
    for (const name of names) {
      await writeFile(join(dir, name), `-- ${name}`);
    }

    const slots = await readSlotFiles(dir);
    assert.deepEqual(
      slots.map((slot) => slot.key),
      [
        "tweakunits",
        "tweakunits3",
        "tweakunits10",
        "tweakdefs",
        "tweakdefs1",
        "tweakdefs2",
        "tweakdefs10",
      ],
    );

    const { lines } = encodeSlots(slots, DEFAULT_MAX);
    assert.deepEqual(
      lines.map((line) => line.split(" ")[1]),
      slots.map((slot) => slot.key),
    );
  });
});

test("over-limit: a blob longer than max is reported and the CLI writes no output", async () => {
  await withTempDir(async (dir) => {
    const source = join(dir, "src");
    const out = join(dir, "out.txt");
    await mkdir(source);
    await writeFile(join(source, "tweakdefs1.lua"), binaryBytes(400, 3));

    const slots = await readSlotFiles(source);
    const result = encodeSlots(slots, 10);
    assert.deepEqual(result.overLimit, ["tweakdefs1"]);

    const run = captureIo();
    assert.equal(await runCli(["encode", source, "-o", out, "--max", "10"], run.io), 1);
    assert.ok(run.err.join("").includes("tweakdefs1"));
    await assert.rejects(access(out));
    assert.equal(run.out.length, 0);
  });
});

test("bad index: none, 0, leading zero, above 29 and non-number suffixes are errors", async () => {
  for (const name of ["tweakdefs0.lua", "tweakdefs01.lua", "tweakdefs30.lua", "tweakunits99.lua", "tweak.lua"]) {
    await withTempDir(async (dir) => {
      await writeFile(join(dir, name), "-- bad");
      await assert.rejects(readSlotFiles(dir), ToolError, name);
    });
  }
});

test("bad index: index 29 is accepted", async () => {
  await withTempDir(async (dir) => {
    await writeFile(join(dir, "tweakdefs29.lua"), "-- ok");
    const slots = await readSlotFiles(dir);
    assert.equal(slots[0].index, 29);
  });
});

test("files that do not start with tweak or end with .lua are ignored", async () => {
  await withTempDir(async (dir) => {
    await writeFile(join(dir, "tweakdefs1.lua"), "-- ok");
    await writeFile(join(dir, "notes.txt"), "ignored");
    await writeFile(join(dir, "mytweakdefs.lua"), "ignored");
    await writeFile(join(dir, "tweakdefs2.lua.bak"), "ignored");
    const slots = await readSlotFiles(dir);
    assert.deepEqual(
      slots.map((slot) => slot.key),
      ["tweakdefs1"],
    );
  });
});

test("no lines: a file without a matching !bset line is an error", async () => {
  assert.throws(() => extractBlobs("hello\r\n!bset othersetting AAAA\r\n"), ToolError);
  await withTempDir(async (dir) => {
    const input = join(dir, "in.txt");
    await writeFile(input, "nothing here\n");
    const run = captureIo();
    assert.equal(await runCli(["decode", input, join(dir, "out")], run.io), 1);
    assert.ok(run.err.join("").length > 0);
  });
});

test("duplicate key: the same key on two lines is an error", async () => {
  const text = "!bset tweakdefs1 AAAA\n!bset tweakdefs1 AAAA\n";
  assert.throws(() => extractBlobs(text), /appears twice: tweakdefs1/);
  await withTempDir(async (dir) => {
    const input = join(dir, "in.txt");
    await writeFile(input, text);
    const run = captureIo();
    assert.equal(await runCli(["decode", input, join(dir, "out")], run.io), 1);
    await assert.rejects(readdir(join(dir, "out")));
  });
});

test("usage: unknown command or missing arguments exit 2", async () => {
  assert.equal(await runCli([], captureIo().io), 2);
  assert.equal(await runCli(["bogus"], captureIo().io), 2);
  assert.equal(await runCli(["decode", "only-one"], captureIo().io), 2);
  assert.equal(await runCli(["encode"], captureIo().io), 2);
  assert.equal(await runCli(["encode", "dir", "--max", "0"], captureIo().io), 2);
});
