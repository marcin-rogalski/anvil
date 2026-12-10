import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MarkdownText } from './MarkdownText';

describe('MarkdownText', () => {
  it('renders plain text as a paragraph', () => {
    const { container } = render(<MarkdownText text="One dropped webhook." />);
    expect(container.querySelector('.anvil-md p')?.textContent).toBe('One dropped webhook.');
  });

  it('renders nothing for text without content', () => {
    const { container } = render(<MarkdownText text={'  \n  '} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders unordered and ordered lists', () => {
    const { container } = render(
      <MarkdownText text={'- the log\n- the webhook\n\n1. fetch\n2. fold'} />,
    );
    expect(container.querySelectorAll('ul li')).toHaveLength(2);
    expect(container.querySelectorAll('ol li')).toHaveLength(2);
    expect(container.querySelector('ul')?.textContent).toBe('the logthe webhook');
  });

  it('renders headings, quotes, rules and fenced code', () => {
    const { container } = render(
      <MarkdownText text={'# Title\n\n> quoted\n\n---\n\n```sh\nmake verify\n```'} />,
    );
    expect(container.querySelector('h1')?.textContent).toBe('Title');
    expect(container.querySelector('blockquote')?.textContent).toBe('quoted');
    expect(container.querySelector('hr')).not.toBeNull();
    expect(container.querySelector('pre code')?.textContent).toBe('make verify');
  });

  it('closes a fence that never closed at the end of the text', () => {
    const { container } = render(<MarkdownText text={'```sh\nmake verify'} />);
    expect(container.querySelector('pre code')?.textContent).toBe('make verify');
  });

  it('keeps single newlines as breaks inside a paragraph', () => {
    const { container } = render(<MarkdownText text={'first line\nsecond line'} />);
    expect(container.querySelectorAll('br')).toHaveLength(1);
    expect(container.querySelector('p')?.textContent).toBe('first linesecond line');
  });

  it('bolds, emphasises and code-spans inline', () => {
    const { container } = render(<MarkdownText text="**bold** *italic* `code` __strong__" />);
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.querySelector('em')?.textContent).toBe('italic');
    expect(container.querySelector('code')?.textContent).toBe('code');
    expect(container.querySelectorAll('strong')).toHaveLength(2);
  });

  it('leaves underscores inside words alone, emphasises a standalone one', () => {
    const { container } = render(
      <MarkdownText text="set max_import_power to 4, cfg_default_ but _kept_ words" />,
    );
    expect(container.querySelectorAll('em')).toHaveLength(1);
    expect(container.querySelector('em')?.textContent).toBe('kept');
    expect(container.textContent).toContain('max_import_power');
    expect(container.textContent).toContain('cfg_default_');
  });

  it('links only http, https and mailto; any other protocol stays text', () => {
    const { container } = render(
      <MarkdownText text="[ok](https://example.com) [no](javascript:alert(1))" />,
    );
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.com');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noreferrer noopener');
    expect(container.textContent).toContain('[no](javascript:alert(1))');
  });

  it('keeps an unterminated marker literal while the reply streams', () => {
    const { container } = render(<MarkdownText text="half **open" streaming />);
    expect(container.textContent).toBe('half **open');
    expect(container.querySelector('.anvil-message-cursor')).not.toBeNull();
  });

  it('keeps the cursor in the last block of a streaming list', () => {
    const { container } = render(<MarkdownText text={'- one\n- two'} streaming />);
    const items = container.querySelectorAll('li');
    expect(items[0]?.querySelector('.anvil-message-cursor')).toBeNull();
    expect(items[1]?.querySelector('.anvil-message-cursor')).not.toBeNull();
  });

  it('lets prose that starts with a number past one stay prose', () => {
    const { container } = render(<MarkdownText text={'Wait —\n2. that is not a list'} />);
    expect(container.querySelector('ol')).toBeNull();
    expect(container.querySelectorAll('p')).toHaveLength(1);
  });
});
