import type { ReactNode } from 'react';

/** Renders markdown the way a reply should read — paragraphs, headings, lists, quotes,
 * fenced code, emphasis, code spans and http(s)/mailto links — as elements, never raw HTML.
 * Unterminated markers stay literal, so a reply mid-stream never shows half a format. */
export function MarkdownText({
  text,
  streaming = false,
  className,
}: {
  text: string;
  streaming?: boolean | undefined;
  className?: string | undefined;
}) {
  const blocks = parseBlocks(text);
  if (blocks.length === 0) return null;
  return (
    <div className={className === undefined ? 'anvil-md' : `anvil-md ${className}`}>
      {blocks.map((block, index) => (
        <MarkdownBlock
          // biome-ignore lint/suspicious/noArrayIndexKey: the blocks of one text never reorder
          key={index}
          block={block}
          streaming={streaming && index === blocks.length - 1}
        />
      ))}
    </div>
  );
}

type Block =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'rule' };

type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'break' }
  | { kind: 'code'; text: string }
  | { kind: 'strong'; tokens: InlineToken[] }
  | { kind: 'emphasis'; tokens: InlineToken[] }
  | { kind: 'link'; tokens: InlineToken[]; href: string };

const FENCE_OPEN = /^ {0,3}```/;
const FENCE_CLOSE = /^ {0,3}```\s*$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?$/;
const RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const UNORDERED_ITEM = /^( {0,3})([-*+])[ \t]+(.*)$/;
const ORDERED_ITEM = /^( {0,3})(\d{1,9})[.)][ \t]+(.*)$/;

const INLINE_PATTERN =
  /`([^`\n]+)`|\*\*(?:[^\s*](?:[\s\S]*?[^\s*])?|[^\s*])\*\*|(?<![\w])__(?:\S(?:[\s\S]*?\S)?)__(?!\w)|(?<!\*)\*(?:[^\s*](?:[\s\S]*?[^\s*])?|[^\s*])\*(?!\*)|(?<![\w])_(?:\S(?:[\s\S]*?\S)?)_(?!\w)|\[([\s\S]*?)\]\(([^\s)]+)\)/g;

const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

function parseBlocks(text: string): Block[] {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    if (FENCE_OPEN.test(line)) {
      const body: string[] = [];
      let j = i + 1;
      while (j < lines.length && !FENCE_CLOSE.test(lines[j] ?? '')) {
        body.push(lines[j] ?? '');
        j += 1;
      }
      if (j < lines.length) j += 1;
      blocks.push({ kind: 'code', text: body.join('\n') });
      i = j;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading !== null) {
      blocks.push({ kind: 'heading', level: (heading[1] ?? '#').length, text: heading[2] ?? '' });
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: 'rule' });
      i += 1;
      continue;
    }
    const quote = QUOTE.exec(line);
    if (quote !== null) {
      const parts = [quote[1] ?? ''];
      let j = i + 1;
      while (j < lines.length) {
        const candidate = lines[j] ?? '';
        const next = QUOTE.exec(candidate);
        if (next !== null) {
          parts.push(next[1] ?? '');
          j += 1;
          continue;
        }
        if (candidate.trim() !== '' && !startsBlock(candidate)) {
          parts.push(candidate.trim());
          j += 1;
          continue;
        }
        break;
      }
      blocks.push({ kind: 'quote', text: parts.join('\n') });
      i = j;
      continue;
    }
    const list = collectList(lines, i);
    if (list !== undefined) {
      blocks.push(list.block);
      i = list.next;
      continue;
    }
    const parts = [line];
    let j = i + 1;
    while (j < lines.length) {
      const candidate = lines[j] ?? '';
      if (candidate.trim() === '' || startsBlock(candidate)) break;
      parts.push(candidate);
      j += 1;
    }
    blocks.push({ kind: 'paragraph', text: parts.join('\n') });
    i = j;
  }
  return blocks;
}

function collectList(
  lines: readonly string[],
  start: number,
): { block: Block; next: number } | undefined {
  const first = lines[start] ?? '';
  const ordered = ORDERED_ITEM.test(first);
  if (!ordered && !UNORDERED_ITEM.test(first)) return undefined;
  const items: string[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const item = ordered ? ORDERED_ITEM.exec(line) : UNORDERED_ITEM.exec(line);
    if (item !== null) {
      items.push(item[3] ?? '');
      i += 1;
      continue;
    }
    if (line.trim() === '') {
      // A blank line only pauses a list; it ends where the items stop.
      let j = i;
      while (j < lines.length && (lines[j] ?? '').trim() === '') j += 1;
      const next = lines[j] ?? '';
      const continues =
        j < lines.length && (ordered ? ORDERED_ITEM.test(next) : UNORDERED_ITEM.test(next));
      if (!continues) break;
      i = j;
      continue;
    }
    if (items.length > 0 && !startsBlock(line)) {
      const previous = items[items.length - 1] ?? '';
      items[items.length - 1] = `${previous}\n${line.trim()}`;
      i += 1;
      continue;
    }
    break;
  }
  return { block: { kind: 'list', ordered, items }, next: i };
}

// What ends a paragraph or an item: another block starting. A numbered list interrupts
// only at 1, as CommonMark rules, so prose that starts with "2024. " stays prose.
function startsBlock(line: string): boolean {
  if (FENCE_OPEN.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line)) {
    return true;
  }
  if (UNORDERED_ITEM.test(line)) return true;
  const ordered = ORDERED_ITEM.exec(line);
  return ordered !== null && ordered[2] === '1';
}

function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const whole = match[0] ?? '';
    const at = match.index ?? 0;
    const code = match[1];
    const label = match[2];
    const href = match[3];
    pushText(tokens, text.slice(cursor, at));
    cursor = at + whole.length;
    if (code !== undefined) {
      tokens.push({ kind: 'code', text: code });
    } else if (label !== undefined && href !== undefined) {
      if (SAFE_LINK.test(href)) tokens.push({ kind: 'link', tokens: parseInline(label), href });
      else tokens.push({ kind: 'text', text: whole });
    } else if (whole.startsWith('**') || whole.startsWith('__')) {
      tokens.push({ kind: 'strong', tokens: parseInline(whole.slice(2, -2)) });
    } else {
      tokens.push({ kind: 'emphasis', tokens: parseInline(whole.slice(1, -1)) });
    }
  }
  pushText(tokens, text.slice(cursor));
  return tokens;
}

function pushText(tokens: InlineToken[], text: string): void {
  const parts = text.split('\n');
  for (const [index, part] of parts.entries()) {
    if (index > 0) tokens.push({ kind: 'break' });
    if (part !== '') tokens.push({ kind: 'text', text: part });
  }
}

function headingTag(level: number): (typeof HEADING_TAGS)[number] {
  return HEADING_TAGS.at(level - 1) ?? 'h6';
}

function toNodes(tokens: readonly InlineToken[]): ReactNode[] {
  // biome-ignore lint/suspicious/noArrayIndexKey: the tokens of one span never reorder
  return tokens.map((token, index) => <TokenView key={index} token={token} />);
}

function TokenView({ token }: { token: InlineToken }) {
  switch (token.kind) {
    case 'text':
      return token.text;
    case 'break':
      return <br />;
    case 'code':
      return <code>{token.text}</code>;
    case 'strong':
      return <strong>{toNodes(token.tokens)}</strong>;
    case 'emphasis':
      return <em>{toNodes(token.tokens)}</em>;
    case 'link':
      return (
        <a href={token.href} target="_blank" rel="noreferrer noopener">
          {toNodes(token.tokens)}
        </a>
      );
  }
}

function MarkdownBlock({ block, streaming }: { block: Block; streaming: boolean }) {
  const cursor = streaming ? <span className="anvil-message-cursor" aria-hidden="true" /> : null;
  switch (block.kind) {
    case 'paragraph':
      return (
        <p>
          {toNodes(parseInline(block.text))}
          {cursor}
        </p>
      );
    case 'heading': {
      const Tag = headingTag(block.level);
      return (
        <Tag>
          {toNodes(parseInline(block.text))}
          {cursor}
        </Tag>
      );
    }
    case 'code':
      return (
        <pre>
          <code>{block.text}</code>
          {cursor}
        </pre>
      );
    case 'quote':
      return (
        <blockquote>
          <p>
            {toNodes(parseInline(block.text))}
            {cursor}
          </p>
        </blockquote>
      );
    case 'list': {
      const items = block.items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the items of one list never reorder
        <li key={index}>
          {toNodes(parseInline(item))}
          {streaming && index === block.items.length - 1 ? cursor : null}
        </li>
      ));
      return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case 'rule':
      return (
        <>
          <hr />
          {cursor}
        </>
      );
  }
}
