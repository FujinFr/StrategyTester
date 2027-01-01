import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { parsePositionStatus } from '../utils/paper';
import { useStatusParam } from './useStatusParam';

function setup(url: string) {
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
  return renderHook(() => ({ param: useStatusParam(parsePositionStatus), location: useLocation() }), { wrapper });
}

describe('useStatusParam', () => {
  it('reads a known status from the URL', () => {
    expect(setup('/p?status=closed').result.current.param[0]).toBe('closed');
  });

  it('an unknown or missing status means no filter', () => {
    expect(setup('/p?status=banana').result.current.param[0]).toBeUndefined();
    expect(setup('/p').result.current.param[0]).toBeUndefined();
  });

  it('setStatus leaves the other params of the page alone', () => {
    const { result } = setup('/p?strategy=filtered&status=closed');
    act(() => result.current.param[1](undefined));
    expect(result.current.location.search).toBe('?strategy=filtered');
  });

  it('setStatus writes the param; undefined clears it', () => {
    const { result } = setup('/p');
    act(() => result.current.param[1]('open'));
    expect(result.current.location.search).toBe('?status=open');
    expect(result.current.param[0]).toBe('open');
    act(() => result.current.param[1](undefined));
    expect(result.current.location.search).toBe('');
    expect(result.current.param[0]).toBeUndefined();
  });
});
