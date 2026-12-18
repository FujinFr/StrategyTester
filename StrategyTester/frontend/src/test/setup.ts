// Vitest setup: jest-dom matchers (toBeInTheDocument…) and a clean DOM + mocks after each test.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// A fixed zone that is NOT UTC: an instant shown in the reader's zone is deterministic, and a UTC display would fail the tests.
process.env.TZ = 'Europe/Paris';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
