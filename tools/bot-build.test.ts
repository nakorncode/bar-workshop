import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ToolError,
  applyPatch,
  buildBot,
  checkSha256,
  parsePatches,
  parseSettings,
  rewriteAiInfo,
  type BotSettings,
} from "./bot-build.ts";

const SETTINGS: BotSettings = {
  source: {
    repo: "https://github.com/example/fake-ai",
    tag: "v0.5.29",
    asset: "Fake-AI-v0.5.29-INSTALL.zip",
    sha256: "0".repeat(64),
    variant: "payload/Fake/v0.5.29",
  },
  engine: "recoil_2026.09.03",
  shortName: "HighRoller",
  version: "0.1.0",
};

// Same shape as the release AIInfo.lua: the value sits on the line after each key.
const AI_INFO = [
  "local infos = {",
  "\t{",
  "\t\tkey    = 'shortName',",
  "\t\tvalue  = 'Apex', -- AI name - !This comment is used for parsing!",
  "\t\tdesc   = 'machine conform name.',",
  "\t},",
  "\t{",
  "\t\tkey    = 'version',",
  "\t\tvalue  = 'v0.5.29', -- AI version - !This comment is used for parsing!",
  "\t},",
  "\t{",
  "\t\tkey    = 'name',",
  "\t\tvalue  = 'ApexUnstable',",
  "\t\tdesc   = 'human readable name.',",
  "\t},",
  "}",
  "",
  "return infos",
  "",
].join("\n");

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "bot-build-test-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function writeFileTree(root: string, files: Record<string, string>): Promise<void> {
  for (const [rel, text] of Object.entries(files)) {
    const path = join(root, ...rel.split("/"));
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, text, "utf8");
  }
}

// A fake release variant folder with the flat layout of payload/<Short>/<version>.
async function fakeVariant(root: string): Promise<string> {
  const variantDir = join(root, "src", "payload", "Fake", "v0.5.29");
  await writeFileTree(variantDir, {
    "AIInfo.lua": AI_INFO,
    "AIOptions.lua": "-- options\n",
    "SkirmishAI.dll": "fake dll bytes",
    "script/main.as": "upstream main\n",
    "config/standard/behaviour.json": "{}\n",
  });
  return variantDir;
}

test("overlay replaces an upstream file and adds a new one", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const overlayDir = join(root, "overlay");
    await writeFileTree(overlayDir, {
      "script/main.as": "overlay main\n",
      "script/extra.as": "new file\n",
    });
    const outDir = join(root, "out");

    const result = await buildBot({ settings: SETTINGS, variantDir, overlayDir, outDir });

    const base = join(outDir, "HighRoller", "0.1.0");
    assert.equal(await readFile(join(base, "script", "main.as"), "utf8"), "overlay main\n");
    assert.equal(await readFile(join(base, "script", "extra.as"), "utf8"), "new file\n");
    assert.equal(
      await readFile(join(base, "config", "standard", "behaviour.json"), "utf8"),
      "{}\n",
    );
    assert.equal(await readFile(join(base, "SkirmishAI.dll"), "utf8"), "fake dll bytes");
    assert.equal(result.files, 7);
  });
});

test("AIInfo.lua is rewritten to identify HighRoller", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const outDir = join(root, "out");

    await buildBot({
      settings: SETTINGS,
      variantDir,
      overlayDir: join(root, "no-overlay"),
      outDir,
    });

    const info = await readFile(join(outDir, "HighRoller", "0.1.0", "AIInfo.lua"), "utf8");
    assert.match(info, /key\s*=\s*'shortName',\n\s*value\s*=\s*'HighRoller'/);
    assert.match(info, /key\s*=\s*'version',\n\s*value\s*=\s*'0\.1\.0'/);
    assert.match(info, /key\s*=\s*'name',\n\s*value\s*=\s*'HighRoller'/);
    assert.doesNotMatch(info, /Apex/);
    assert.match(info, /-- AI name - !This comment is used for parsing!/);
  });
});

test("the README names the engine version and the base release", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const outDir = join(root, "out");
    await buildBot({ settings: SETTINGS, variantDir, overlayDir: join(root, "none"), outDir });

    const readme = await readFile(join(outDir, "README.txt"), "utf8");
    assert.match(readme, /recoil_2026\.09\.03/);
    assert.match(readme, /v0\.5\.29/);
    assert.match(readme, /CircuitAI, GPL-2\.0/);
  });
});

test("rewriteAiInfo fails when an entry is missing", () => {
  const withoutVersion = AI_INFO.replace("key    = 'version',", "key    = 'ver',");
  assert.throws(() => rewriteAiInfo(withoutVersion, "HighRoller", "0.1.0"), ToolError);
});

test("missing AIInfo.lua fails the build", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    await rm(join(variantDir, "AIInfo.lua"));
    const outDir = join(root, "out");

    await assert.rejects(
      buildBot({ settings: SETTINGS, variantDir, overlayDir: join(root, "none"), outDir }),
      ToolError,
    );
    await assert.rejects(access(join(outDir, "HighRoller")));
  });
});

test("an overlay file outside the install layout fails the build", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const overlayDir = join(root, "overlay");
    await writeFileTree(overlayDir, { "notes/readme.txt": "misplaced\n" });

    await assert.rejects(
      buildBot({ settings: SETTINGS, variantDir, overlayDir, outDir: join(root, "out") }),
      ToolError,
    );
  });
});

test("an empty overlay folder works", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const overlayDir = join(root, "overlay");
    await mkdir(overlayDir, { recursive: true });
    const outDir = join(root, "out");

    await buildBot({ settings: SETTINGS, variantDir, overlayDir, outDir });

    assert.equal(
      await readFile(join(outDir, "HighRoller", "0.1.0", "script", "main.as"), "utf8"),
      "upstream main\n",
    );
  });
});

test("an earlier build is replaced", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const outDir = join(root, "out");
    const options = { settings: SETTINGS, variantDir, overlayDir: join(root, "none"), outDir };
    await buildBot(options);
    await writeFileTree(outDir, { "HighRoller/0.0.9/stale.as": "old\n" });
    await writeFile(`${outDir}.zip`, "old zip");

    await buildBot(options);

    await assert.rejects(access(join(outDir, "HighRoller", "0.0.9")));
  });
});

test("a folder or file that is not an earlier build is left alone", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const overlayDir = join(root, "none");
    await writeFileTree(root, {
      "docs/notes.txt": "mine\n",
      "project/README.txt": "My own project\n",
      "plain.txt": "mine\n",
      "backup.zip": "mine\n",
    });

    for (const name of ["docs", "project", "plain.txt", "backup"]) {
      const outDir = join(root, name);
      await assert.rejects(
        buildBot({ settings: SETTINGS, variantDir, overlayDir, outDir }),
        ToolError,
      );
    }
    assert.equal(await readFile(join(root, "docs", "notes.txt"), "utf8"), "mine\n");
    assert.equal(await readFile(join(root, "project", "README.txt"), "utf8"), "My own project\n");
    assert.equal(await readFile(join(root, "plain.txt"), "utf8"), "mine\n");
    assert.equal(await readFile(join(root, "backup.zip"), "utf8"), "mine\n");
  });
});

test("checkSha256 rejects a file whose hash differs", async () => {
  await withTempDir(async (root) => {
    const path = join(root, "asset.zip");
    await writeFile(path, "not the release");
    await assert.rejects(checkSha256(path, "0".repeat(64)), ToolError);
  });
});

test("parseSettings rejects a short hash", () => {
  const text = JSON.stringify({
    source: {
      repo: "https://github.com/example/fake-ai",
      tag: "v0.5.29",
      asset: "x.zip",
      sha256: "83bd7a4",
      variant: "payload/Apex/v0.5.29",
    },
    engine: "recoil_2026.09.03",
    shortName: "HighRoller",
    version: "0.1.0",
  });
  assert.throws(() => parseSettings(text), ToolError);
});

test("a patch edits the released file and is applied", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const outDir = join(root, "out");
    const patches = [{ file: "script/main.as", find: "upstream main", replace: "patched main" }];

    await buildBot({ settings: SETTINGS, variantDir, overlayDir: join(root, "none"), outDir, patches });

    assert.equal(
      await readFile(join(outDir, "HighRoller", "0.1.0", "script", "main.as"), "utf8"),
      "patched main\n",
    );
  });
});

test("a patch whose anchor is missing fails the build before the output is touched", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const outDir = join(root, "out");
    const patches = [{ file: "script/main.as", find: "not in the file", replace: "x" }];

    await assert.rejects(
      buildBot({ settings: SETTINGS, variantDir, overlayDir: join(root, "none"), outDir, patches }),
      ToolError,
    );
    await assert.rejects(access(outDir));
  });
});

test("a patch whose anchor occurs twice fails the build", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const overlayDir = join(root, "overlay");
    await writeFileTree(overlayDir, { "script/main.as": "x x\n" });
    const patches = [{ file: "script/main.as", find: "x", replace: "y" }];

    await assert.rejects(
      buildBot({ settings: SETTINGS, variantDir, overlayDir, outDir: join(root, "out"), patches }),
      ToolError,
    );
  });
});

test("a patch for a file that is not in the bot fails the build", async () => {
  await withTempDir(async (root) => {
    const variantDir = await fakeVariant(root);
    const patches = [{ file: "script/absent.as", find: "a", replace: "b" }];

    await assert.rejects(
      buildBot({ settings: SETTINGS, variantDir, overlayDir: join(root, "none"), outDir: join(root, "out"), patches }),
      ToolError,
    );
  });
});

test("applyPatch replaces the single occurrence and keeps the rest", () => {
  const text = applyPatch("one two three\n", { file: "f.as", find: "two", replace: "2" });
  assert.equal(text, "one 2 three\n");
  assert.throws(() => applyPatch("a a", { file: "f.as", find: "a", replace: "b" }), ToolError);
  assert.throws(() => applyPatch("a", { file: "f.as", find: "z", replace: "b" }), ToolError);
});

test("parsePatches rejects a file outside config/ and script/", () => {
  const ok = parsePatches(JSON.stringify([{ file: "script/a.as", find: "a", replace: "" }]));
  assert.equal(ok.length, 1);
  assert.throws(
    () => parsePatches(JSON.stringify([{ file: "../x.as", find: "a", replace: "b" }])),
    ToolError,
  );
});
