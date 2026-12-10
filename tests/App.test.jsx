import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

describe('VectorForge Editor UI', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'Guest' } }),
      }),
    );
  });

  it('renders VectorForge workspace, tools, inspector, layers, and opens Projects & Auth modals', () => {
    render(<App />);

    expect(screen.getByText('VectorForge')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rectangle/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Undo/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Redo/i })).toBeDisabled();

    // Switch to Layers tab and verify empty state
    fireEvent.click(screen.getByRole('tab', { name: /Layers/i }));
    expect(screen.getByText(/No layers yet/i)).toBeInTheDocument();

    // Open Projects modal and create a new design
    fireEvent.click(screen.getByRole('button', { name: /Projects/i }));
    expect(screen.getByText(/Projects Workspace/i)).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/New design name/i);
    fireEvent.change(nameInput, { target: { value: 'Brand Mark' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ New Design/i }));
    expect(screen.getByRole('button', { name: 'Brand Mark' })).toBeInTheDocument();

    // Open Auth modal
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
    expect(screen.getByText(/Sign In to VectorForge/i)).toBeInTheDocument();
  });
});
