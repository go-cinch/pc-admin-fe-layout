import { requiredEntry } from '#/utils/required-entry';

import { isObject, stable } from './catalog-model';

export interface JsonCodeLine {
  text: string;
  path: string[];
  number: number;
  tokens: { kind: string; text: string }[];
}
export interface JsonComparisonRow {
  local?: JsonCodeLine;
  online?: JsonCodeLine;
  block: null | number;
}
export interface JsonComparisonBlock {
  id: number;
  start: number;
  end: number;
  paths: string[][];
}
export interface JsonComparisonResult {
  rows: JsonComparisonRow[];
  blocks: JsonComparisonBlock[];
  localText: string;
  onlineText: string;
}
export interface CompareJsonAsyncOptions {
  signal?: AbortSignal;
  sliceMs?: number;
}
type Edit = { local?: number; online?: number };

function createAbortError() {
  const error = new Error('JSON comparison aborted');
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw createAbortError();
}

function yieldToMain(signal?: AbortSignal) {
  throwIfAborted(signal);
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, 0);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createSlicer(sliceMs = 8, signal?: AbortSignal) {
  let started = performance.now();
  let operations = 0;
  return async (force = false) => {
    throwIfAborted(signal);
    operations += 1;
    if (!force && operations % 64 !== 0) return;
    if (force || performance.now() - started >= sliceMs) {
      await yieldToMain(signal);
      started = performance.now();
    }
  };
}

function isJsonSerializableValue(value: unknown): boolean {
  return (
    value !== undefined &&
    typeof value !== 'function' &&
    typeof value !== 'symbol'
  );
}

function resolveJsonValue(value: unknown): unknown {
  if (
    value !== null &&
    typeof value === 'object' &&
    'toJSON' in value &&
    typeof (value as { toJSON?: unknown }).toJSON === 'function'
  ) {
    return (value as { toJSON: () => unknown }).toJSON();
  }
  return value;
}

function tokens(text: string): JsonCodeLine['tokens'] {
  const result: JsonCodeLine['tokens'] = [];
  const expression =
    /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
  let offset = 0;
  for (const match of text.matchAll(expression)) {
    if (match.index > offset)
      result.push({ kind: 'plain', text: text.slice(offset, match.index) });
    let selectedKind = 'literal';
    if (match[1]) selectedKind = match[2] ? 'key' : 'string';
    else if (match[3]) selectedKind = 'number';
    result.push({
      kind: selectedKind,
      text: match[0],
    });
    offset = match.index + match[0].length;
  }
  if (offset < text.length)
    result.push({ kind: 'plain', text: text.slice(offset) });
  return result;
}

function jsonLines(value: unknown): JsonCodeLine[] {
  const lines: JsonCodeLine[] = [];
  function push(text: string, path: string[]) {
    lines.push({ text, path, number: lines.length + 1, tokens: tokens(text) });
  }
  function write(
    value: unknown,
    path: string[],
    depth: number,
    label = '',
    comma = '',
  ) {
    const indent = ' '.repeat(depth);
    let entries: (readonly [string, unknown])[] = [];
    if (Array.isArray(value)) {
      entries = value.map((item, index) => [String(index), item] as const);
    } else if (isObject(value)) {
      entries = Object.entries(value);
    }
    if (entries.length > 0) {
      const array = Array.isArray(value);
      push(indent + label + (array ? '[' : '{'), path);
      entries.forEach(([key, item], index) =>
        write(
          item,
          [...path, key],
          depth + 2,
          array ? '' : `${JSON.stringify(key)}: `,
          index < entries.length - 1 ? ',' : '',
        ),
      );
      push(indent + (array ? ']' : '}') + comma, path);
    } else push(indent + label + JSON.stringify(value) + comma, path);
  }
  write(JSON.parse(stable(value)), [], 0);
  return lines;
}

// Myers handles repeated JSON lines without allocating a full document matrix.
// Cap its search and use unique-line anchors to split large replacements.
function repeatedLineEdits(
  local: JsonCodeLine[],
  online: JsonCodeLine[],
  a: number,
  b: number,
  c: number,
  d: number,
): Edit[] | undefined {
  const width = b - a;
  const height = d - c;
  const positions = new Map<number, number>([[1, 0]]);
  const trace: Map<number, number>[] = [];
  for (
    let distance = 0;
    distance <= Math.min(width + height, 256);
    distance++
  ) {
    trace.push(new Map(positions));
    for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
      let x =
        diagonal === -distance ||
        (diagonal !== distance &&
          (positions.get(diagonal - 1) ?? 0) <
            (positions.get(diagonal + 1) ?? 0))
          ? (positions.get(diagonal + 1) ?? 0)
          : (positions.get(diagonal - 1) ?? 0) + 1;
      let y = x - diagonal;
      while (
        x < width &&
        y < height &&
        requiredEntry(local[a + x], 'diff entry').text ===
          requiredEntry(online[c + y], 'diff entry').text
      ) {
        x += 1;
        y += 1;
      }
      positions.set(diagonal, x);
      if (x < width || y < height) continue;
      const result: Edit[] = [];
      x = width;
      y = height;
      for (let step = distance; step >= 0; step--) {
        const previous = requiredEntry(trace[step], 'diff entry');
        const k = x - y;
        const previousK =
          k === -step ||
          (k !== step &&
            (previous.get(k - 1) ?? 0) < (previous.get(k + 1) ?? 0))
            ? k + 1
            : k - 1;
        const previousX = previous.get(previousK) ?? 0;
        const previousY = previousX - previousK;
        while (x > previousX && y > previousY)
          result.push({ local: a + --x, online: c + --y });
        if (step === 0) break;
        if (x === previousX) result.push({ online: c + --y });
        else result.push({ local: a + --x });
      }
      return result.toReversed();
    }
  }
}

function uniqueAnchors(
  local: JsonCodeLine[],
  online: JsonCodeLine[],
  a: number,
  b: number,
  c: number,
  d: number,
): [number, number][] {
  const left = new Map<string, number>();
  const right = new Map<string, number>();
  for (let i = a; i < b; i++) {
    const { text } = requiredEntry(local[i], 'local diff line');
    left.set(text, left.has(text) ? -1 : i);
  }
  for (let i = c; i < d; i++) {
    const { text } = requiredEntry(online[i], 'published diff line');
    right.set(text, right.has(text) ? -1 : i);
  }
  const pairs: [number, number][] = [];
  for (const [text, index] of left) {
    const other = right.get(text);
    if (index >= 0 && other !== undefined && other >= 0)
      pairs.push([index, other]);
  }
  const tails: number[] = [];
  const previous = new Int32Array(pairs.length).fill(-1);
  pairs.forEach((pair, index) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const tail = requiredEntry(tails[middle], 'anchor index');
      const previousPair = requiredEntry(pairs[tail], 'anchor pair');
      if (previousPair[1] < pair[1]) low = middle + 1;
      else high = middle;
    }
    previous[index] = low ? requiredEntry(tails[low - 1], 'diff entry') : -1;
    tails[low] = index;
  });
  const anchors: [number, number][] = [];
  for (
    let index = tails.at(-1) ?? -1;
    index >= 0;
    index = requiredEntry(previous[index], 'diff entry')
  )
    anchors.push(requiredEntry(pairs[index], 'diff entry'));
  return anchors.toReversed();
}

export function compareJson(
  localValue: unknown,
  onlineValue: unknown,
): JsonComparisonResult {
  const local = jsonLines(localValue);
  const online = jsonLines(onlineValue);
  const edits: Edit[] = [];
  function compare(a: number, b: number, c: number, d: number) {
    while (
      a < b &&
      c < d &&
      requiredEntry(local[a], 'diff entry').text ===
        requiredEntry(online[c], 'diff entry').text
    )
      edits.push({ local: a++, online: c++ });
    let suffix = 0;
    while (
      a < b - suffix &&
      c < d - suffix &&
      requiredEntry(local[b - suffix - 1], 'diff entry').text ===
        requiredEntry(online[d - suffix - 1], 'diff entry').text
    )
      suffix += 1;
    const leftEnd = b - suffix;
    const rightEnd = d - suffix;
    if (a === leftEnd || c === rightEnd) {
      for (let i = a; i < leftEnd; i++) edits.push({ local: i });
      for (let i = c; i < rightEnd; i++) edits.push({ online: i });
    } else {
      const anchors = uniqueAnchors(local, online, a, leftEnd, c, rightEnd);
      if (anchors.length > 0) {
        for (const [left, right] of anchors) {
          compare(a, left, c, right);
          edits.push({ local: left, online: right });
          a = left + 1;
          c = right + 1;
        }
        compare(a, leftEnd, c, rightEnd);
      } else {
        const repeated = repeatedLineEdits(
          local,
          online,
          a,
          leftEnd,
          c,
          rightEnd,
        );
        if (repeated) edits.push(...repeated);
        else {
          for (let i = a; i < leftEnd; i++) edits.push({ local: i });
          for (let i = c; i < rightEnd; i++) edits.push({ online: i });
        }
      }
    }
    for (let i = 0; i < suffix; i++)
      edits.push({ local: leftEnd + i, online: rightEnd + i });
  }
  compare(0, local.length, 0, online.length);
  const rows: JsonComparisonRow[] = [];
  const blocks: JsonComparisonBlock[] = [];
  for (let i = 0; i < edits.length; ) {
    const edit = requiredEntry(edits[i], 'diff entry');
    if (edit.local !== undefined && edit.online !== undefined) {
      rows.push({
        local: local[edit.local],
        online: online[edit.online],
        block: null,
      });
      i += 1;
      continue;
    }
    const left: JsonCodeLine[] = [];
    const right: JsonCodeLine[] = [];
    while (i < edits.length) {
      const entry = requiredEntry(edits[i], 'diff entry');
      if (entry.local !== undefined && entry.online !== undefined) break;
      if (entry.local !== undefined)
        left.push(requiredEntry(local[entry.local], 'diff entry'));
      if (entry.online !== undefined)
        right.push(requiredEntry(online[entry.online], 'diff entry'));
      i += 1;
    }
    const block: JsonComparisonBlock = {
      id: blocks.length,
      start: rows.length,
      end: rows.length + Math.max(left.length, right.length) - 1,
      paths: [...left, ...right].map((line) => line.path),
    };
    for (let index = 0; index < Math.max(left.length, right.length); index++)
      rows.push({ local: left[index], online: right[index], block: block.id });
    blocks.push(block);
  }
  return {
    rows,
    blocks,
    localText: local.map((line) => line.text).join('\n'),
    onlineText: online.map((line) => line.text).join('\n'),
  };
}

type LineFrame =
  | {
      comma: string;
      depth: number;
      kind: 'value';
      label: string;
      path: string[];
      value: unknown;
    }
  | {
      kind: 'close';
      path: string[];
      text: string;
    };

async function jsonLinesAsync(
  rootValue: unknown,
  maybeYield: (force?: boolean) => Promise<void>,
): Promise<JsonCodeLine[]> {
  const lines: JsonCodeLine[] = [];
  const stack: LineFrame[] = [
    {
      kind: 'value',
      value: rootValue,
      path: [],
      depth: 0,
      label: '',
      comma: '',
    },
  ];
  const pushLine = (text: string, path: string[]) => {
    lines.push({ text, path, number: lines.length + 1, tokens: tokens(text) });
  };
  while (stack.length > 0) {
    await maybeYield();
    const frame = stack.pop();
    if (!frame) break;
    if (frame.kind === 'close') {
      pushLine(frame.text, frame.path);
      continue;
    }
    const indent = ' '.repeat(frame.depth);
    const resolved = resolveJsonValue(frame.value);
    if (Array.isArray(resolved)) {
      if (resolved.length === 0) {
        pushLine(`${indent}${frame.label}[]${frame.comma}`, frame.path);
        continue;
      }
      pushLine(`${indent}${frame.label}[`, frame.path);
      stack.push({
        kind: 'close',
        text: `${indent}]${frame.comma}`,
        path: frame.path,
      });
      for (let index = resolved.length - 1; index >= 0; index--) {
        const rawItem = resolved[index];
        stack.push({
          kind: 'value',
          value: isJsonSerializableValue(rawItem) ? rawItem : null,
          path: [...frame.path, String(index)],
          depth: frame.depth + 2,
          label: '',
          comma: index < resolved.length - 1 ? ',' : '',
        });
      }
      continue;
    }
    if (isObject(resolved)) {
      const entries = Object.keys(resolved)
        .toSorted()
        .flatMap((key) => {
          const entryValue = resolved[key];
          return isJsonSerializableValue(entryValue)
            ? ([[key, entryValue]] as const)
            : [];
        });
      if (entries.length === 0) {
        pushLine(`${indent}${frame.label}{}${frame.comma}`, frame.path);
        continue;
      }
      pushLine(`${indent}${frame.label}{`, frame.path);
      stack.push({
        kind: 'close',
        text: `${indent}}${frame.comma}`,
        path: frame.path,
      });
      for (let index = entries.length - 1; index >= 0; index--) {
        const entry = entries[index];
        if (!entry) continue;
        const [key, item] = entry;
        stack.push({
          kind: 'value',
          value: item,
          path: [...frame.path, key],
          depth: frame.depth + 2,
          label: `${JSON.stringify(key)}: `,
          comma: index < entries.length - 1 ? ',' : '',
        });
      }
      continue;
    }
    const serialized = JSON.stringify(resolved) ?? 'null';
    pushLine(`${indent}${frame.label}${serialized}${frame.comma}`, frame.path);
  }
  return lines;
}

export async function compareJsonAsync(
  localValue: unknown,
  onlineValue: unknown,
  options: CompareJsonAsyncOptions = {},
): Promise<JsonComparisonResult> {
  const maybeYield = createSlicer(options.sliceMs ?? 8, options.signal);
  const local = await jsonLinesAsync(localValue, maybeYield);
  await maybeYield(true);
  const online = await jsonLinesAsync(onlineValue, maybeYield);
  await maybeYield(true);

  const edits: Edit[] = [];
  async function compare(a: number, b: number, c: number, d: number) {
    while (
      a < b &&
      c < d &&
      requiredEntry(local[a], 'diff entry').text ===
        requiredEntry(online[c], 'diff entry').text
    ) {
      edits.push({ local: a++, online: c++ });
      await maybeYield();
    }
    let suffix = 0;
    while (
      a < b - suffix &&
      c < d - suffix &&
      requiredEntry(local[b - suffix - 1], 'diff entry').text ===
        requiredEntry(online[d - suffix - 1], 'diff entry').text
    ) {
      suffix += 1;
      await maybeYield();
    }
    const leftEnd = b - suffix;
    const rightEnd = d - suffix;
    if (a === leftEnd || c === rightEnd) {
      for (let i = a; i < leftEnd; i++) {
        edits.push({ local: i });
        await maybeYield();
      }
      for (let i = c; i < rightEnd; i++) {
        edits.push({ online: i });
        await maybeYield();
      }
    } else {
      await maybeYield();
      const anchors = uniqueAnchors(local, online, a, leftEnd, c, rightEnd);
      if (anchors.length > 0) {
        for (const [left, right] of anchors) {
          await compare(a, left, c, right);
          edits.push({ local: left, online: right });
          a = left + 1;
          c = right + 1;
          await maybeYield();
        }
        await compare(a, leftEnd, c, rightEnd);
      } else {
        const repeated = repeatedLineEdits(
          local,
          online,
          a,
          leftEnd,
          c,
          rightEnd,
        );
        if (repeated) edits.push(...repeated);
        else {
          for (let i = a; i < leftEnd; i++) {
            edits.push({ local: i });
            await maybeYield();
          }
          for (let i = c; i < rightEnd; i++) {
            edits.push({ online: i });
            await maybeYield();
          }
        }
      }
    }
    for (let i = 0; i < suffix; i++) {
      edits.push({ local: leftEnd + i, online: rightEnd + i });
      await maybeYield();
    }
  }

  await compare(0, local.length, 0, online.length);
  await maybeYield();

  const rows: JsonComparisonRow[] = [];
  const blocks: JsonComparisonBlock[] = [];
  for (let i = 0; i < edits.length; ) {
    await maybeYield();
    const edit = requiredEntry(edits[i], 'diff entry');
    if (edit.local !== undefined && edit.online !== undefined) {
      rows.push({
        local: local[edit.local],
        online: online[edit.online],
        block: null,
      });
      i += 1;
      continue;
    }
    const left: JsonCodeLine[] = [];
    const right: JsonCodeLine[] = [];
    while (i < edits.length) {
      const entry = requiredEntry(edits[i], 'diff entry');
      if (entry.local !== undefined && entry.online !== undefined) break;
      if (entry.local !== undefined)
        left.push(requiredEntry(local[entry.local], 'diff entry'));
      if (entry.online !== undefined)
        right.push(requiredEntry(online[entry.online], 'diff entry'));
      i += 1;
    }
    const block: JsonComparisonBlock = {
      id: blocks.length,
      start: rows.length,
      end: rows.length + Math.max(left.length, right.length) - 1,
      paths: [...left, ...right].map((line) => line.path),
    };
    for (let index = 0; index < Math.max(left.length, right.length); index++)
      rows.push({ local: left[index], online: right[index], block: block.id });
    blocks.push(block);
  }
  await maybeYield();
  return {
    rows,
    blocks,
    localText: local.map((line) => line.text).join('\n'),
    onlineText: online.map((line) => line.text).join('\n'),
  };
}
