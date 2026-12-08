import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useStableCallback } from '../../hooks/useStableCallback';

describe('useStableCallback', () => {
  it('keeps one function, which runs the latest callback', () => {
    const { result, rerender } = renderHook(
      ({ label }: { label: string }) =>
        useStableCallback((name: string) => `${label} ${name}`),
      { initialProps: { label: 'Hello' } }
    );
    const first = result.current;
    expect(first('Ann')).toBe('Hello Ann');

    rerender({ label: 'Bye' });
    expect(result.current).toBe(first);
    expect(first('Ann')).toBe('Bye Ann');
  });
});
