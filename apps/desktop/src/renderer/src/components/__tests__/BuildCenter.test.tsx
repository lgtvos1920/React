/// <reference types="@testing-library/jest-dom" />
// @ts-ignore
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BuildCenter } from '../BuildCenter';

describe('BuildCenter Component', () => {
  const defaultProps = {
    progress: 0,
    message: '',
    onCancel: vi.fn(),
    onRetry: vi.fn(),
    results: null,
    error: null,
    isCancelled: false
  };

  it('renders all six stages', () => {
    render(<BuildCenter {...defaultProps} />);
    const stages = [
      'Environment Check',
      'Emulator Selection',
      'Conversion',
      'Gradle Build',
      'APK Installation',
      'Application Launch'
    ];
    stages.forEach(stage => {
      expect(screen.getByText(stage)).toBeInTheDocument();
    });
  });

  it('calls onCancel when cancel button is clicked', () => {
    const onCancel = vi.fn();
    render(<BuildCenter {...defaultProps} onCancel={onCancel} />);
    const cancelButton = screen.getByText('Cancel Pipeline');
    fireEvent.click(cancelButton);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('displays retry button when error occurs', () => {
    const onRetry = vi.fn();
    render(<BuildCenter {...defaultProps} error="Failed at conversion" onRetry={onRetry} />);
    const retryButton = screen.getByText('Retry Pipeline');
    expect(retryButton).toBeInTheDocument();
    fireEvent.click(retryButton);
    expect(onRetry).toHaveBeenCalledTimes(1);
    
    // Ensure Cancel button is gone
    expect(screen.queryByText('Cancel Pipeline')).not.toBeInTheDocument();
  });

  it('displays retry button when cancelled', () => {
    render(<BuildCenter {...defaultProps} isCancelled={true} />);
    expect(screen.getByText('Retry Pipeline')).toBeInTheDocument();
  });

  it('displays logs accurately and shows error messages', () => {
    render(<BuildCenter {...defaultProps} message="Building Gradle..." error="Build failed" />);
    expect(screen.getByText('Building Gradle...')).toBeInTheDocument();
    expect(screen.getByText('Error: Build failed')).toBeInTheDocument();
  });
  
  it('has polite aria-live attribute for accessibility', () => {
    const { container } = render(<BuildCenter {...defaultProps} />);
    expect(container.querySelector('[aria-live="polite"]')).toBeInTheDocument();
  });
});
