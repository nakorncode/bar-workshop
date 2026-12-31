// Decode and encode Beyond All Reason lobby tweak lines (`!bset <key> <blob>`).
// Run with: node tools/tweak.ts <command> ...
// Blobs are base64url without padding; the decoded bytes are Lua source.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_MAX = 16384;
export const MAX_INDEX = 29;

const KEY_PATTERN = /^tweak(defs|units)(\d{0,2})$/;
const BSET_PATTERN = /!bset\s+(\S+)\s+(\S+)/;
// Padding is accepted on decode because some shared lines carry it; encode never writes it.
const BLOB_PATTERN = /^[A-Za-z0-9_-]+={0,2}$/;
const USAGE = [
  "Usage:",
  "  node tools/tweak.ts decode <file.txt> <outDir>",
  "  node tools/tweak.ts encode <dir> [-o <out.txt>] [--max <chars>]",
].join("\n");

export class UsageError extends Error {}
export class ToolError extends Error {}

export interface DecodedSlot {
  key: string;
  bytes: Buffer;
}

export interface SlotFile {
  key: string;
  kind: "units" | "defs";
  index: number;
  bytes: Buffer;
}

export interface EncodeResult {
  lines: string[];
  sizes: { key: string; chars: number }[];
  overLimit: string[];
}

export interface Io {
  stdout(text: string): void;
  stderr(text: string): void;
}

// Returns the slot info for a key whose index is none or 1-29, or null otherwise.
export function slotInfo(key: string): { kind: "units" | "defs"; index: number } | null {
  const match = KEY_PATTERN.exec(key);
  if (match === null) {
    return null;
  }
  const digits = match[2];
  let index = 0;
  if (digits !== "") {
    if (digits.startsWith("0")) {
      return null;
    }
    index = Number(digits);
    if (index < 1 || index > MAX_INDEX) {
      return null;
    }
  }
  return { kind: match[1] === "units" ? "units" : "defs", index };
}

// Finds every `!bset <key> <blob>` line whose key matches the tweak key pattern.
// Throws ToolError when there is none or when a key appears twice.
export function extractBlobs(text: string): DecodedSlot[] {
  const seen = new Map<string, Buffer>();
  for (const line of text.split(/\r?\n/)) {
    const match = BSET_PATTERN.exec(line);
    if (match === null) {
      continue;
    }
    const key = match[1];
    const blob = match[2];
    if (!KEY_PATTERN.test(key)) {
      continue;
    }
    if (!BLOB_PATTERN.test(blob)) {
      throw new ToolError(`blob for ${key} is not base64url`);
    }
    if (seen.has(key)) {
      throw new ToolError(`key appears twice: ${key}`);
    }
    seen.set(key, Buffer.from(blob, "base64url"));
  }
  if (seen.size === 0) {
    throw new ToolError("no !bset line with a tweakdefs or tweakunits key");
  }
  return [...seen].map(([key, bytes]) => ({ key, bytes }));
}

// Reads every tweak*.lua file in a directory, in the game's processing order:
// tweakunits first, then tweakdefs, each by numeric index (no number = 0).
export async function readSlotFiles(dir: string): Promise<SlotFile[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const slots: SlotFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const name = entry.name;
    if (!name.startsWith("tweak") || !name.endsWith(".lua")) {
      continue;
    }
    const key = name.slice(0, -".lua".length);
    const info = slotInfo(key);
    if (info === null) {
      throw new ToolError(`file name is not a valid tweak key or index (1-${MAX_INDEX}): ${name}`);
    }
    const bytes = await readFile(join(dir, name));
    slots.push({ key, kind: info.kind, index: info.index, bytes });
  }
  if (slots.length === 0) {
    throw new ToolError(`no tweak*.lua files in ${dir}`);
  }
  slots.sort((a, b) => {
    if (a.kind !== b.kind) {
      return a.kind === "units" ? -1 : 1;
    }
    return a.index - b.index;
  });
  return slots;
}

// Builds one `!bset` line per slot, in the order given, and reports sizes and over-limit keys.
export function encodeSlots(slots: SlotFile[], max: number): EncodeResult {
  const lines: string[] = [];
  const sizes: { key: string; chars: number }[] = [];
  const overLimit: string[] = [];
  for (const slot of slots) {
    const blob = slot.bytes.toString("base64url");
    lines.push(`!bset ${slot.key} ${blob}`);
    sizes.push({ key: slot.key, chars: blob.length });
    if (blob.length > max) {
      overLimit.push(slot.key);
    }
  }
  return { lines, sizes, overLimit };
}

// Decodes a tweak lines file into one Lua file per key in outDir.
export async function decodeFile(inputPath: string, outDir: string, io: Io): Promise<void> {
  const text = await readFile(inputPath, "utf8");
  const slots = extractBlobs(text);
  await mkdir(outDir, { recursive: true });
  for (const slot of slots) {
    const target = join(outDir, `${slot.key}.lua`);
    await writeFile(target, slot.bytes);
    io.stdout(`${target}\n`);
  }
}

async function runDecode(args: string[], io: Io): Promise<void> {
  if (args.length !== 2) {
    throw new UsageError("decode needs <file.txt> <outDir>");
  }
  await decodeFile(args[0], args[1], io);
}

async function runEncode(args: string[], io: Io): Promise<void> {
  const positional: string[] = [];
  let outPath: string | undefined;
  let max = DEFAULT_MAX;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-o") {
      if (i + 1 >= args.length) {
        throw new UsageError("-o needs a file path");
      }
      outPath = args[++i];
    } else if (arg === "--max") {
      const value = args[++i];
      if (value === undefined || !/^\d+$/.test(value) || Number(value) < 1) {
        throw new UsageError("--max needs a positive whole number");
      }
      max = Number(value);
    } else if (arg.startsWith("-")) {
      throw new UsageError(`unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) {
    throw new UsageError("encode needs exactly one <dir>");
  }

  const slots = await readSlotFiles(positional[0]);
  const result = encodeSlots(slots, max);
  for (const size of result.sizes) {
    io.stderr(`${size.key}: ${size.chars} chars (limit ${max})\n`);
  }
  if (result.overLimit.length > 0) {
    throw new ToolError(`blob over ${max} chars: ${result.overLimit.join(", ")}`);
  }

  const text = `${result.lines.join("\n")}\n`;
  if (outPath !== undefined) {
    await writeFile(outPath, text, "utf8");
  } else {
    io.stdout(text);
  }
}

// Runs the CLI with the arguments after the script name and returns the exit code.
export async function runCli(argv: string[], io: Io = processIo()): Promise<number> {
  const [command, ...rest] = argv;
  try {
    if (command === "decode") {
      await runDecode(rest, io);
    } else if (command === "encode") {
      await runEncode(rest, io);
    } else {
      throw new UsageError(command === undefined ? "no command given" : `unknown command: ${command}`);
    }
    return 0;
  } catch (err) {
    if (err instanceof UsageError) {
      io.stderr(`${err.message}\n${USAGE}\n`);
      return 2;
    }
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`error: ${message}\n`);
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
