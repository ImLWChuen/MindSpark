import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App.js';

describe('Client App Shell', () => {
  it('renders the PPDK Digital Learning Platform heading', () => {
    render(<App />);
    expect(screen.getByText('PPDK Digital Learning Platform')).toBeTruthy();
  });
});
