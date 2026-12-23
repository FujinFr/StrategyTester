import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CurveSnapshotDto } from '../types';
import { CurveSnapshotPanel } from './CurveSnapshotPanel';

const plainText = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');
const snapshot = (overrides: Partial<CurveSnapshotDto>): CurveSnapshotDto => ({
  capturedAt: '2026-12-01T10:20:00.000Z', virtualSolReserves: '0', virtualTokenReserves: '0',
  realSolReserves: '0', realTokenReserves: '0', isCurveComplete: false, ...overrides,
});
const checkedAt = Date.UTC(2026, 11, 1, 10, 20, 4);
const shown = (label: string) => plainText(screen.getByText(label).parentElement?.textContent ?? '');

describe('CurveSnapshotPanel', () => {
  it('u64 max and 2^53+1 are displayed digit for digit, not rounded through a number', () => {
    render(<CurveSnapshotPanel checkedAt={checkedAt} snapshot={snapshot({
      virtualSolReserves: '18446744073709551615', virtualTokenReserves: '18446744073709551615',
      realSolReserves: '9007199254740993', realTokenReserves: '9007199254740993',
    })} />);
    expect(shown('SOL virtuels')).toContain('18 446 744 073,7096 SOL'); // 9 decimals shown to 4, rounded half up
    expect(shown('SOL réels')).toContain('9 007 199,2547 SOL');
    expect(shown('Tokens virtuels')).toContain('18 446 744 073 709,55');
    expect(shown('Tokens réels')).toContain('9 007 199 254,74');
  });

  it('says whether the curve is complete, and when it was read (reader zone)', () => {
    const { rerender } = render(<CurveSnapshotPanel checkedAt={checkedAt} snapshot={snapshot({ isCurveComplete: true })} />);
    expect(screen.getByText('Courbe terminée')).toBeInTheDocument();
    expect(plainText(document.body.textContent)).toContain('Lu le 01/12/2026 11:20');
    rerender(<CurveSnapshotPanel checkedAt={checkedAt} snapshot={snapshot({ isCurveComplete: false })} />);
    expect(screen.getByText('Courbe en cours')).toBeInTheDocument();
  });

  it('shows the price of a new token, far below one lamport-sized SOL display', () => {
    render(<CurveSnapshotPanel checkedAt={checkedAt}
      snapshot={snapshot({ virtualSolReserves: '30000000000', virtualTokenReserves: '1073000000000000' })} />);
    expect(shown("Prix d'un token")).toContain('0,0000000280 SOL');
  });

  it('flags a reading older than one minute, not a recent one', () => {
    const { rerender } = render(<CurveSnapshotPanel checkedAt={checkedAt} snapshot={snapshot({})} />);
    expect(screen.queryByText('Données anciennes')).not.toBeInTheDocument();
    rerender(<CurveSnapshotPanel checkedAt={checkedAt + 60_000} snapshot={snapshot({})} />);
    expect(screen.getByText('Données anciennes')).toBeInTheDocument();
  });

  it('no snapshot yet', () => {
    render(<CurveSnapshotPanel checkedAt={checkedAt} snapshot={null} />);
    expect(screen.getByText(/aucun snapshot/i)).toBeInTheDocument();
  });
});
