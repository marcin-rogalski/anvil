import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Message, MessageEvent } from './Message';

describe('Message', () => {
  it('splits text on blank lines into paragraphs', () => {
    render(<Message speaker="assistant" author="Qwen3 30B" time="07:40" text={'One.\n\nTwo.'} />);
    expect(screen.getByText('One.').tagName).toBe('P');
    expect(screen.getByText('Two.').tagName).toBe('P');
    expect(screen.getByRole('article')).toHaveAttribute('data-speaker', 'assistant');
  });

  it('marks a streaming reply busy and draws the cursor at its end', () => {
    const { container } = render(
      <Message speaker="assistant" author="Qwen3 30B" time="Now" text="Partial" streaming />,
    );
    expect(screen.getByRole('article')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.anvil-message-cursor')).not.toBeNull();
  });

  it('draws no cursor once the reply has finished', () => {
    const { container } = render(
      <Message speaker="user" author="You" time="07:40" text="Summarise the night." />,
    );
    expect(container.querySelector('.anvil-message-cursor')).toBeNull();
    expect(screen.getByRole('article')).not.toHaveAttribute('aria-busy');
  });
});

describe('MessageEvent', () => {
  it('names the source of an outside event', () => {
    render(<MessageEvent source="Webhook note" text="deploy finished" meta="07:42" />);
    expect(screen.getByText('Webhook note:')).toBeInTheDocument();
    expect(screen.getByText('deploy finished', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('07:42')).toBeInTheDocument();
  });
});
