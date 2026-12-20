import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Logo } from '../src/components/ui/Logo';
import { MarkdownRenderer } from '../src/components/chat/MarkdownRenderer';

describe('UI Components', () => {
  it('renders PITECH AI brand wordmark', () => {
    render(<Logo />);
    expect(screen.getByText('PITECH AI')).toBeInTheDocument();
  });

  it('renders markdown headings, code blocks with copy button, and safe external links', () => {
    const md = [
      '## Test Plan',
      '',
      'Visit [Docs](https://example.com) or [Bad](javascript:alert(1)).',
      '',
      '```ts',
      'const status: string = "ok";',
      '```',
    ].join('\n');

    render(<MarkdownRenderer content={md} />);
    expect(screen.getByRole('heading', { name: 'Test Plan' })).toBeInTheDocument();

    const safeLink = screen.getByRole('link', { name: 'Docs' });
    expect(safeLink).toHaveAttribute('href', 'https://example.com');
    expect(safeLink).toHaveAttribute('rel', 'noopener noreferrer');

    const blockedLink = screen.getByRole('link', { name: 'Bad' });
    expect(blockedLink).toHaveAttribute('href', '#');

    expect(screen.getByRole('button', { name: /Copy ts code/i })).toBeInTheDocument();
  });
});
