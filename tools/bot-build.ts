// Build the HighRoller AI bot: the Apex release zip (apexearth/bar-ai) with our overlay files on top.
// Run with: node tools/bot-build.ts [--source <zip>] [--out <dir>]
// Without --source the pinned release asset is downloaded into .cache/ and checked against its SHA-256.
// The output folder mirrors <BAR data>\engine\<engine>\AI\Skirmish\ and holds a README.txt beside it.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

export class UsageError extends Error {}
export class ToolError extends Error {}

export interface BotSettings {
  source: {
    repo: string;
    tag: string;
    asset: string;
    sha256: string;
    // Folder inside the release zip that the installer copies, e.g. payload/Apex/v0.5.29.
    variant: string;
  };
  engine: string;
  shortName: string;
  version: string;
}

export interface Io {
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface Plan {
  // Path relative to the output folder, with "/" separators.
  target: string;
  // Path inside the bot folder, e.g. script/main.as, with "/" separators.
  place: string;
  source: string;
  isAiInfo: boolean;
}

// One text edit of a bot file, from rarity/bot/patches.json. find must occur exactly once in the file.
export interface Patch {
  file: string;
  find: string;
  replace: string;
}

export interface BuildResult {
  files: number;
  bytes: number;
}

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SETTINGS_PATH = join(REPO_ROOT, "rarity", "bot", "bot.json");
const OVERLAY_DIR = join(REPO_ROOT, "rarity", "bot", "overlay");
const PATCHES_PATH = join(REPO_ROOT, "rarity", "bot", "patches.json");
const CACHE_DIR = join(REPO_ROOT, ".cache");
const USAGE = ["Usage:", "  node tools/bot-build.ts [--source <zip>] [--out <dir>]"].join("\n");

const DESCRIPTION = "A Beyond All Reason AI bot that favours high-rarity combat units.";

// Files at the top of the variant folder that the engine loads by name.
const ENGINE_FILES = ["AIInfo.lua", "AIOptions.lua", "SkirmishAI.dll"];
const REQUIRED_FILES = ["AIInfo.lua", "SkirmishAI.dll"];
// Folders the overlay may replace or extend, as the release payload has them.
const OVERLAY_DIRS = ["config/", "script/"];

// Parses and checks rarity/bot/bot.json. Throws ToolError on any missing or malformed field.
export function parseSettings(text: string): BotSettings {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new ToolError(`bot.json is not valid JSON: ${errorMessage(err)}`);
  }
  const obj = requireObject(raw, "bot.json");
  const source = requireObject(obj.source, "source");
  const settings: BotSettings = {
    source: {
      repo: requireString(source.repo, "source.repo"),
      tag: requireString(source.tag, "source.tag"),
      asset: requireString(source.asset, "source.asset"),
      sha256: requireString(source.sha256, "source.sha256"),
      variant: requireString(source.variant, "source.variant"),
    },
    engine: requireString(obj.engine, "engine"),
    shortName: requireString(obj.shortName, "shortName"),
    version: requireString(obj.version, "version"),
  };
  if (!settings.source.repo.startsWith("https://github.com/")) {
    throw new ToolError("source.repo must be an https://github.com/ URL");
  }
  if (!/^v\d+(\.\d+)+$/.test(settings.source.tag)) {
    throw new ToolError("source.tag must look like v0.5.29");
  }
  if (!/^[A-Za-z0-9._-]+\.zip$/.test(settings.source.asset)) {
    throw new ToolError("source.asset must be a plain .zip file name");
  }
  if (!/^[0-9a-f]{64}$/.test(settings.source.sha256)) {
    throw new ToolError("source.sha256 must be 64 lowercase hex characters");
  }
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(settings.shortName)) {
    throw new ToolError("shortName must start with a letter and use letters, digits or _");
  }
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(settings.version)) {
    throw new ToolError("version must be a plain folder name such as 0.1.0");
  }
  return settings;
}

// Parses rarity/bot/patches.json: a JSON list of {file, find, replace} strings. Throws ToolError on a bad entry.
export function parsePatches(text: string): Patch[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new ToolError(`patches.json is not valid JSON: ${errorMessage(err)}`);
  }
  if (!Array.isArray(raw)) {
    throw new ToolError("patches.json must be a list");
  }
  return raw.map((item, i) => {
    const obj = requireObject(item, `patches[${i}]`);
    const patch: Patch = {
      file: requireString(obj.file, `patches[${i}].file`),
      find: requireString(obj.find, `patches[${i}].find`),
      replace: typeof obj.replace === "string" ? obj.replace : requireString(obj.replace, `patches[${i}].replace`),
    };
    if (!OVERLAY_DIRS.some((dir) => patch.file.startsWith(dir)) || patch.file.split("/").includes("..")) {
      throw new ToolError(`patches[${i}].file must be a path under config/ or script/: ${patch.file}`);
    }
    return patch;
  });
}

// Applies one patch to the text of its file. Throws ToolError unless find occurs exactly once.
export function applyPatch(text: string, patch: Patch): string {
  const first = text.indexOf(patch.find);
  if (first < 0) {
    throw new ToolError(`patch anchor not found in ${patch.file}: ${JSON.stringify(patch.find)}`);
  }
  if (text.indexOf(patch.find, first + 1) >= 0) {
    throw new ToolError(`patch anchor is not unique in ${patch.file}: ${JSON.stringify(patch.find)}`);
  }
  return text.slice(0, first) + patch.replace + text.slice(first + patch.find.length);
}

function requireObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ToolError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || value === "") {
    throw new ToolError(`${label} must be a non-empty string`);
  }
  return value;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Sets the value of one `key = '<name>'` entry in an AIInfo.lua table. The upstream format puts
// the value on the line after the key; the upstream deploy tool depends on that layout.
function setValue(text: string, key: string, value: string): string {
  const pattern = new RegExp(`(key\\s*=\\s*'${key}'\\s*,\\s*\\n\\s*value\\s*=\\s*)'[^'\\n]*'`, "g");
  const count = (text.match(pattern) ?? []).length;
  if (count !== 1) {
    throw new ToolError(`AIInfo.lua: expected one '${key}' entry, found ${count}`);
  }
  return text.replace(pattern, (_match, head: string) => `${head}'${value}'`);
}

// Rewrites shortName, name and version so the bot is identified as ours, not as Apex.
export function rewriteAiInfo(text: string, shortName: string, version: string): string {
  let out = setValue(text, "shortName", shortName);
  out = setValue(out, "name", shortName);
  out = setValue(out, "version", version);
  return out;
}

// Lists files under root as "/"-separated paths relative to root. Dot-named entries are skipped
// only when skipDotted is set (overlay folders may hold placeholder files).
async function listFiles(root: string, skipDotted: boolean, prefix = ""): Promise<string[]> {
  const dir = prefix === "" ? root : join(root, ...prefix.split("/"));
  if (!existsSync(dir)) {
    return [];
  }
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (skipDotted && entry.name.startsWith(".")) {
      continue;
    }
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      found.push(...(await listFiles(root, skipDotted, rel)));
    } else if (entry.isFile()) {
      found.push(rel);
    }
  }
  return found.sort();
}

function overlayAllowed(rel: string): boolean {
  return ENGINE_FILES.includes(rel) || OVERLAY_DIRS.some((dir) => rel.startsWith(dir));
}

// Decides which file fills each place in the output: the overlay file when there is one, otherwise
// the release file. Every file of the release variant folder is kept, as the release installer
// copies the whole folder. Throws ToolError for a missing AIInfo.lua or DLL, or an overlay file
// outside the engine files and the config and script folders.
export async function planFiles(
  variantDir: string,
  overlayDir: string,
  settings: BotSettings,
): Promise<Plan[]> {
  const overlayFiles = await listFiles(overlayDir, true);
  for (const rel of overlayFiles) {
    if (!overlayAllowed(rel)) {
      throw new ToolError(`overlay file is not part of the install layout: ${rel}`);
    }
  }
  const chosen = new Map<string, string>();
  for (const rel of await listFiles(variantDir, false)) {
    chosen.set(rel, join(variantDir, ...rel.split("/")));
  }
  for (const rel of overlayFiles) {
    chosen.set(rel, join(overlayDir, ...rel.split("/")));
  }
  for (const name of REQUIRED_FILES) {
    if (!chosen.has(name)) {
      throw new ToolError(`${name} is missing from the release variant and the overlay`);
    }
  }
  const base = `${settings.shortName}/${settings.version}`;
  return [...chosen].map(([place, source]) => ({
    target: `${base}/${place}`,
    place,
    source,
    isAiInfo: place === "AIInfo.lua",
  }));
}

export function readmeText(settings: BotSettings): string {
  const base = `${settings.shortName}\\${settings.version}`;
  return [
    `${settings.shortName} ${settings.version}`,
    DESCRIPTION,
    "",
    "Based on Apex by apexearth (CircuitAI, GPL-2.0).",
    `Base: ${settings.source.repo} release ${settings.source.tag}, asset ${settings.source.asset}`,
    `Base asset SHA-256: ${settings.source.sha256}`,
    "",
    `ENGINE: this build needs BAR engine exactly ${settings.engine}.`,
    "On any other engine the AI fails to load with no useful error.",
    "",
    "WHO NEEDS THIS",
    "  Only the player hosting the game. Everyone else just joins the lobby.",
    "",
    "INSTALL BY HAND",
    `  1. Find your BAR engine folder: <BAR install>\\data\\engine\\${settings.engine}\\`,
    "     (usually C:\\Users\\<you>\\AppData\\Local\\Programs\\Beyond-All-Reason)",
    "     If the folder has another name, this build does not match your engine.",
    "  2. Close BAR first. Copy the HighRoller folder from this package into:",
    `       <BAR install>\\data\\engine\\${settings.engine}\\AI\\Skirmish\\`,
    "     so that this file exists:",
    `       ...\\AI\\Skirmish\\${base}\\AIInfo.lua`,
    "  3. Delete any other HighRoller version folder there. The engine loads the highest version.",
    "  4. The lobby's simple AI list hides this AI. With BAR closed, make an empty file named",
    "     devmode.txt in <BAR install>\\data\\ . Start BAR, open Settings > Developer and untick",
    "     'Simple AI list'. (The release Install.bat does this for you.)",
    "  5. In a lobby, Add AI and pick HighRoller.",
    "",
    "BAR engine updates wipe this folder. Repeat steps 1 to 2 after every update.",
    "",
    "CREDIT",
    "  Based on Apex by apexearth (https://github.com/apexearth), CircuitAI, GPL-2.0.",
    "",
  ].join("\n");
}

// Throws ToolError unless replacing outDir and outDir.zip can lose nothing of the user's: outDir is
// an earlier build of this bot, or it is missing or empty and there is no zip beside it.
async function checkReplaceable(outDir: string, shortName: string): Promise<void> {
  const info = await lstat(outDir).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") {
      return null;
    }
    throw err;
  });
  const entries = info?.isDirectory() ? await readdir(outDir) : [];
  if (info?.isDirectory() && entries.includes("README.txt")) {
    const onlyOurs = entries.every((name) => name === "README.txt" || name === shortName);
    const readme = await readFile(join(outDir, "README.txt"), "utf8");
    if (onlyOurs && readme.startsWith(`${shortName} `) && readme.includes(DESCRIPTION)) {
      return;
    }
  }
  if (info !== null && (!info.isDirectory() || entries.length > 0)) {
    throw new ToolError(`refusing to replace ${outDir}: it is not an earlier ${shortName} build`);
  }
  if (existsSync(`${outDir}.zip`)) {
    throw new ToolError(`refusing to overwrite ${outDir}.zip: delete it or choose another --out`);
  }
}

// Writes the install layout and README.txt into outDir. outDir is replaced, so it must be missing,
// empty or an earlier build.
export async function buildBot(options: {
  settings: BotSettings;
  variantDir: string;
  overlayDir: string;
  outDir: string;
  patches?: Patch[];
}): Promise<BuildResult> {
  const { settings, variantDir, overlayDir, outDir } = options;
  const patches = options.patches ?? [];
  if (REPO_ROOT === outDir || REPO_ROOT.startsWith(outDir + sep)) {
    throw new ToolError(`refusing to replace a folder that holds the repository: ${outDir}`);
  }
  const plans = await planFiles(variantDir, overlayDir, settings);
  // Patches apply to the file each place finally holds (overlay or release), in list order.
  // Everything is checked here, before the output folder is touched.
  const patched = new Map<string, string>();
  for (const patch of patches) {
    const plan = plans.find((p) => p.place === patch.file);
    if (plan === undefined) {
      throw new ToolError(`patch file is not in the bot: ${patch.file}`);
    }
    const current = patched.get(patch.file) ?? (await readFile(plan.source, "utf8"));
    patched.set(patch.file, applyPatch(current, patch));
  }
  await checkReplaceable(outDir, settings.shortName);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  // Written first so that an interrupted build is still recognised and can be replaced.
  const readme = Buffer.from(readmeText(settings), "utf8");
  await writeFile(join(outDir, "README.txt"), readme);
  let bytes = readme.length;
  for (const plan of plans) {
    const dest = join(outDir, ...plan.target.split("/"));
    await mkdir(dirname(dest), { recursive: true });
    let data: Buffer;
    if (plan.isAiInfo) {
      data = Buffer.from(rewriteAiInfo(await readFile(plan.source, "utf8"), settings.shortName, settings.version), "utf8");
    } else if (patched.has(plan.place)) {
      data = Buffer.from(patched.get(plan.place) ?? "", "utf8");
    } else {
      data = await readFile(plan.source);
    }
    await writeFile(dest, data);
    bytes += data.length;
  }
  return { files: plans.length + 1, bytes };
}

export async function sha256Of(path: string): Promise<string> {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

// Throws ToolError when the file at path does not have the expected SHA-256.
export async function checkSha256(path: string, expected: string): Promise<void> {
  const actual = await sha256Of(path);
  if (actual !== expected) {
    throw new ToolError(`SHA-256 mismatch for ${path}: got ${actual}, expected ${expected}`);
  }
}

// Downloads the release asset into the cache, or reuses the cached copy when its hash matches.
export async function downloadArchive(settings: BotSettings, io: Io): Promise<string> {
  const { repo, tag, asset, sha256 } = settings.source;
  const path = join(CACHE_DIR, asset);
  if (existsSync(path) && (await sha256Of(path)) === sha256) {
    io.stderr(`using cached ${path}\n`);
    return path;
  }
  const url = `${repo}/releases/download/${tag}/${asset}`;
  io.stderr(`downloading ${url}\n`);
  let response: Response;
  try {
    response = await fetch(url, { headers: { "User-Agent": "bar-workshop-bot-build" } });
  } catch (err) {
    throw new ToolError(`download failed: ${errorMessage(err)}`);
  }
  if (!response.ok) {
    throw new ToolError(`download failed: HTTP ${response.status} for ${url}`);
  }
  await mkdir(CACHE_DIR, { recursive: true });
  const part = `${path}.part`;
  await writeFile(part, Buffer.from(await response.arrayBuffer()));
  try {
    await checkSha256(part, sha256);
  } catch (err) {
    await rm(part, { force: true });
    throw err;
  }
  await rename(part, path);
  return path;
}

// The system tar reads and writes zip on Windows and macOS (bsdtar). Returns null elsewhere.
function systemTar(): string | null {
  if (process.platform === "win32") {
    return join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  }
  if (process.platform === "darwin") {
    return "tar";
  }
  return null;
}

// Extracts the release zip into a cache folder named after its hash and returns that folder.
export async function extractArchive(zipPath: string, sha256: string): Promise<string> {
  const tar = systemTar();
  if (tar === null) {
    throw new ToolError("reading the release zip needs bsdtar (Windows or macOS)");
  }
  const dir = join(CACHE_DIR, `extract-${sha256.slice(0, 12)}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await run(tar, ["-x", "-f", zipPath, "-C", dir], { encoding: "utf8" });
  return dir;
}

// Zips outDir into outDir + ".zip" with the system tar. Returns null where tar cannot write zip.
export async function packZip(outDir: string): Promise<string | null> {
  const tar = systemTar();
  if (tar === null) {
    return null;
  }
  const zipPath = `${outDir}.zip`;
  const entries = await readdir(outDir);
  await rm(zipPath, { force: true });
  await run(tar, ["-a", "-c", "-f", zipPath, "-C", outDir, ...entries], { encoding: "utf8" });
  if (!existsSync(zipPath)) {
    throw new ToolError(`tar did not write ${zipPath}`);
  }
  return zipPath;
}

function parseArgs(argv: string[]): { source?: string; out?: string } {
  const opts: { source?: string; out?: string } = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--source" || arg === "--out") {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) {
        throw new UsageError(`${arg} needs a path`);
      }
      if (arg === "--source") {
        opts.source = value;
      } else {
        opts.out = value;
      }
    } else {
      throw new UsageError(`unknown argument: ${arg}`);
    }
  }
  return opts;
}

// Runs the CLI with the arguments after the script name and returns the exit code.
export async function runCli(argv: string[], io: Io = processIo()): Promise<number> {
  try {
    const opts = parseArgs(argv);
    const settings = parseSettings(await readFile(SETTINGS_PATH, "utf8"));
    const zipPath = opts.source !== undefined ? resolve(opts.source) : await downloadArchive(settings, io);
    await checkSha256(zipPath, settings.source.sha256);
    const extracted = await extractArchive(zipPath, settings.source.sha256);
    const variantDir = join(extracted, ...settings.source.variant.split("/"));
    if (!existsSync(variantDir)) {
      throw new ToolError(`no ${settings.source.variant} folder in the release zip`);
    }
    const outDir = resolve(opts.out ?? join(REPO_ROOT, "dist", settings.shortName));
    const patches = parsePatches(await readFile(PATCHES_PATH, "utf8"));
    const result = await buildBot({ settings, variantDir, overlayDir: OVERLAY_DIR, outDir, patches });
    io.stdout(`built ${settings.shortName} ${settings.version} in ${outDir}\n`);
    io.stdout(`  ${result.files} files, ${result.bytes} bytes\n`);
    const packed = await packZip(outDir);
    if (packed === null) {
      io.stderr("zip skipped: tar cannot write zip on this system\n");
    } else {
      io.stdout(`  zip ${packed} (${(await stat(packed)).size} bytes)\n`);
    }
    return 0;
  } catch (err) {
    if (err instanceof UsageError) {
      io.stderr(`${err.message}\n${USAGE}\n`);
      return 2;
    }
    io.stderr(`error: ${errorMessage(err)}\n`);
    return 1;
  }
}

function processIo(): Io {
  return {
    stdout: (text) => {
      process.stdout.write(text);
    },
    stderr: (text) => {
      process.stderr.write(text);
    },
  };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runCli(process.argv.slice(2));
}
