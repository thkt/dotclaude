// 生成元: thkt/feedback-loop scripts/build.ts。直接編集せず、正本を変更して再生成してください
// バージョン: 0.5.6
import { plugin } from 'bun';
import { afterAll, mock } from 'bun:test';
import * as fs from 'node:fs';
import fsObject from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Bun 1.4.5のplugin()で読み込むモジュールをテストごとに記録します。
// onLoadはundefined返却を拒否するため、コードをUTF-8文字列とloaderで返します。

const recordDirVariable = 'FEEDBACK_LOOP_RECORD_DIR';
const recordTopVariable = 'FEEDBACK_LOOP_RECORD_TOP';
// テストファイルを起動した側が決めた持ち主です。子のbunは環境変数で引き継ぎます。
const recordOwnerVariable = 'FEEDBACK_LOOP_RECORD_TEST';

const recordedPattern = /^(?!.*[\\/]node_modules[\\/]).*\.(?:[cm]?[jt]sx?)$/;
const loaders = new Map<string, Bun.Loader>([
  ['ts', 'ts'],
  ['mts', 'ts'],
  ['cts', 'ts'],
  ['tsx', 'tsx'],
  ['js', 'js'],
  ['mjs', 'js'],
  ['cjs', 'js'],
  ['jsx', 'jsx'],
]);

const fileReaders = [
  'readFile',
  'readFileSync',
  'createReadStream',
  'open',
  'openSync',
  'readdir',
  'readdirSync',
  'opendir',
  'opendirSync',
  'stat',
  'statSync',
  'lstat',
  'lstatSync',
  'exists',
  'existsSync',
  'access',
  'accessSync',
];
const unrecordedSegments = new Set(['node_modules', '.git', '.feedback-loop-records']);
const originalKey = Symbol.for('feedback-loop.record-modules.original');

type InputKind = 'module' | 'read' | 'list' | 'tree';
const inputKinds = new Set<unknown>(['module', 'read', 'list', 'tree']);
const inputSets = { module: 'modules', read: 'reads', list: 'lists', tree: 'trees' } as const;
const listingReaders = new Set(['readdir', 'readdirSync', 'opendir', 'opendirSync']);
export type RecordedInputs = Record<(typeof inputSets)[InputKind], Set<string>>;
type Reader = (this: unknown, ...args: unknown[]) => unknown;
type ReadListener = (name: string, args: unknown[]) => void;

export function recorderEnv(
  env: NodeJS.ProcessEnv,
  recordDir: string,
  preloadPath: string,
  top: string,
): NodeJS.ProcessEnv {
  if (/\s/.test(preloadPath)) {
    throw new Error(
      `BUN_OPTIONS cannot carry a recorder path with whitespace / 空白を含む記録器のパスは渡せません: ${preloadPath}`,
    );
  }
  const preload = `--preload=${preloadPath}`;
  const options = (env.BUN_OPTIONS ?? '').split(/\s+/).filter(Boolean);
  const next: NodeJS.ProcessEnv = {
    ...env,
    BUN_OPTIONS: [...options.filter((o) => o !== preload), preload].join(' '),
    [recordDirVariable]: recordDir,
    [recordTopVariable]: top,
  };
  delete next[recordOwnerVariable];
  return next;
}

function isInputKind(value: unknown): value is InputKind {
  return inputKinds.has(value);
}

function recordLine(line: string, file: string): [string, string, InputKind] {
  const entry: unknown = JSON.parse(line);
  const fields: unknown[] = Array.isArray(entry) && entry.length === 3 ? entry : [];
  const [owner, path, kind] = fields;
  if (typeof owner !== 'string' || typeof path !== 'string' || !isInputKind(kind)) {
    throw new Error(`Invalid record line in ${file}: ${line}`);
  }
  return [owner, path, kind];
}

export async function readRecords(recordDir: string): Promise<Map<string, RecordedInputs>> {
  const records = new Map<string, RecordedInputs>();
  for (const name of readdirSync(recordDir)) {
    if (!name.endsWith('.jsonl')) {
      continue;
    }
    const file = join(recordDir, name);
    for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
      const [owner, path, kind] = recordLine(line, file);
      const inputs = records.get(owner) ?? {
        modules: new Set<string>(),
        reads: new Set<string>(),
        lists: new Set<string>(),
        trees: new Set<string>(),
      };
      inputs[inputSets[kind]].add(path);
      records.set(owner, inputs);
    }
  }
  return records;
}

function pathOf(target: unknown): string | undefined {
  if (typeof target === 'string') {
    return resolve(target);
  }
  if (target instanceof URL) {
    return target.protocol === 'file:' ? fileURLToPath(target) : undefined;
  }
  return target instanceof Uint8Array ? resolve(Buffer.from(target).toString()) : undefined;
}

function insideTop(top: string, path: string): boolean {
  const fromTop = relative(top, path);
  return (
    !isAbsolute(fromTop) &&
    fromTop !== '..' &&
    !fromTop.startsWith(`..${sep}`) &&
    !fromTop.split(sep).some((segment) => unrecordedSegments.has(segment))
  );
}

function readKind(name: string, options: unknown): InputKind {
  if (!listingReaders.has(name)) {
    return 'read';
  }
  return typeof options === 'object' && options !== null && ownValue(options, 'recursive') === true
    ? 'tree'
    : 'list';
}

function isReader(value: unknown): value is Reader {
  return typeof value === 'function';
}

function ownValue(target: unknown, key: PropertyKey): unknown {
  return Object.getOwnPropertyDescriptor(target, key)?.value;
}

function wrapReader(current: Reader, name: string, onRead: ReadListener): Reader {
  const unwrapped = ownValue(current, originalKey);
  const original = isReader(unwrapped) ? unwrapped : current;
  const wrapper: Reader = function (this: unknown, ...args: unknown[]) {
    onRead(name, args);
    return original.apply(this, args);
  };
  for (const key of Reflect.ownKeys(original)) {
    const descriptor = Object.getOwnPropertyDescriptor(original, key);
    if (key !== 'prototype' && descriptor !== undefined) {
      Object.defineProperty(wrapper, key, descriptor);
    }
  }
  Object.defineProperty(wrapper, originalKey, { value: original });
  return wrapper;
}

function wrapReaders(target: unknown, onRead: ReadListener) {
  const wrapped: Record<string, Reader> = {};
  for (const name of fileReaders) {
    const current = ownValue(target, name);
    if (isReader(current)) {
      wrapped[name] = wrapReader(current, name, onRead);
    }
  }
  return wrapped;
}

async function replaceFileSystem(onRead: ReadListener) {
  const syncReaders = wrapReaders(fs, onRead);
  const promiseReaders = wrapReaders(fsPromises, onRead);
  const promisesObject = fs.promises;
  Object.assign(promisesObject, promiseReaders);
  Object.assign(fsObject, syncReaders);
  const file = ownValue(Bun, 'file');
  if (isReader(file)) {
    Object.defineProperty(Bun, 'file', { value: wrapReader(file, 'file', onRead) });
  }
  const syncModule = () => ({ ...fs, ...syncReaders, promises: promisesObject, default: fsObject });
  const promisesModule = () => ({ ...fsPromises, ...promiseReaders, default: promisesObject });
  await Promise.all([
    ...['node:fs', 'fs'].map((name) => mock.module(name, syncModule)),
    ...['node:fs/promises', 'fs/promises'].map((name) => mock.module(name, promisesModule)),
  ]);
  return syncReaders.readFileSync;
}

async function assertReplaced(onRead: ReadListener) {
  const unsupported = `node:fsの読み込みを記録できません。Bun ${Bun.version}のmock.moduleがnode:fsを差し替えませんでした`;
  let expected;
  try {
    expected = await replaceFileSystem(onRead);
  } catch (error) {
    throw new Error(`${unsupported}: ${String(error)}`, { cause: error });
  }
  const current = await import('node:fs');
  if (expected === undefined || current.readFileSync !== expected) {
    throw new Error(unsupported);
  }
}

async function register(recordDir: string, top: string) {
  mkdirSync(recordDir, { recursive: true });
  // 後からテストがnode:fsをmockしても、記録器の読み書きを製品のI/O観測へ混ぜません。
  const readModule = readFileSync;
  const appendRecord = appendFileSync;
  // 起動したテストファイルが決めた持ち主を子のbunが受け取った場合は、子が読むテストファイルで持ち主を変えません。
  const inherited = process.env[recordOwnerVariable];
  const recordFile = join(recordDir, `${process.pid}.jsonl`);
  const written = new Set<string>();
  let owner = inherited;

  const record = (path: string, kind: InputKind) => {
    if (owner !== undefined && isAbsolute(path)) {
      const line = JSON.stringify([owner, path, kind]);
      if (!written.has(line)) {
        written.add(line);
        appendRecord(recordFile, `${line}\n`);
      }
    }
  };
  const recordModule = (path: string) => {
    if (!path.split(/[\\/]/).includes('node_modules')) {
      record(path, 'module');
    }
  };
  const recordRead = (name: string, args: unknown[]) => {
    const path = pathOf(args[0]);
    if (path !== undefined && insideTop(top, path)) {
      record(path, readKind(name, args[1]));
    }
  };

  // JSONとTOMLはBun既定のloaderが読み、onLoadを通りません。テストの終わりに、読み込み済みのパスを記録します。
  const recordCachedData = () => {
    for (const path of Object.keys(createRequire(import.meta.url).cache)) {
      if (/\.(?:json|toml)$/.test(path)) {
        recordModule(path);
      }
    }
  };
  // bun testの中で読み込まれたかを表します。持ち主にするのは、bun testが実行するテストファイルだけです。
  let inTestRunner = false;
  try {
    afterAll(() => {
      // 持ち主がないと記録が残らず、実行後の照合が原因を示さない診断で止まります。
      if (owner === undefined) {
        throw new Error(
          `No record owner for the running test file / 依存記録の持ち主を決められません: Bun.main=${Bun.main}, Bun ${Bun.version}`,
        );
      }
      recordCachedData();
    });
    inTestRunner = true;
  } catch (error) {
    // 同じpreloadを使う通常の子Bunにはテストのライフサイクルがありません。
    if (
      !(error instanceof Error) ||
      !error.message.startsWith('Cannot use afterAll() outside of the test runner.')
    ) {
      throw error;
    }
    process.on('exit', recordCachedData);
  }

  await assertReplaced(recordRead);

  plugin({
    name: 'record-modules',
    setup(build) {
      build.onLoad({ filter: recordedPattern }, (args) => {
        const path = args.path;
        // Bun 1.4.5のbun testでは、Bun.mainが実行中のテストファイルを指します。文書にない挙動で、記録のテストが確かめます。
        // テストがimportする別のテストファイルは、持ち主にしません。
        if (inherited === undefined && inTestRunner && path === Bun.main) {
          owner = path;
          process.env[recordOwnerVariable] = path;
        }
        recordModule(path);
        const loader = loaders.get(path.slice(path.lastIndexOf('.') + 1));
        if (loader === undefined) {
          throw new Error(`No loader for recorded module: ${path}`);
        }
        return { contents: readModule(path, 'utf8'), loader };
      });
    },
  });
}

const activeRecordDir = process.env[recordDirVariable];
const activeRecordTop = process.env[recordTopVariable];
if (
  activeRecordDir !== undefined &&
  activeRecordDir !== '' &&
  activeRecordTop !== undefined &&
  activeRecordTop !== ''
) {
  await register(activeRecordDir, activeRecordTop);
}
