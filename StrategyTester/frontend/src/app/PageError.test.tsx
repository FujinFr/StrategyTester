import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lazyPage } from '@/common/utils/lazy-page';
import { NotFoundPage } from './NotFoundPage';
import { OpeningBar } from './OpeningBar';
import { PageError } from './PageError';

const GONE = new TypeError('Failed to fetch dynamically imported module');
let arrive: () => void = () => undefined;

function Crash(): never {
  throw new Error('crash');
}

const openAt = (path: string) => render(
  <RouterProvider router={createMemoryRouter([{
    element: <><OpeningBar /><Link to="/there">top bar</Link><Link to="/slow">slow page</Link><Outlet /></>,
    children: [{
      errorElement: <PageError />,
      children: [
        { path: '/there', lazy: lazyPage(async () => ({ default: () => <p>the page</p> })) },
        { path: '/slow', lazy: lazyPage(() => new Promise((resolve) => { arrive = () => resolve({ default: () => <p>at last</p> }); })) },
        { path: '/gone', lazy: lazyPage(() => Promise.reject(GONE)) },
        { path: '/crash', element: <Crash /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    }],
  }], { initialEntries: [path] })} />,
);

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

it('opens a page whose code is downloaded on demand', async () => {
  openAt('/there');
  expect(await screen.findByText('the page')).toBeInTheDocument();
});

it.each(['/gone', '/crash'])('%s: offers to reload under the same top bar, and another page still opens', async (path) => {
  openAt(path);
  expect(await screen.findByRole('button', { name: 'Reload' })).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('link', { name: 'top bar' }));
  expect(await screen.findByText('the page')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
});

it('leaves the cause in the console', async () => {
  openAt('/gone');
  await screen.findByRole('button', { name: 'Reload' });
  expect(console.error).toHaveBeenCalledWith(GONE);
});

it('shows a bar over the old page while the next one is downloaded', async () => {
  openAt('/there');
  await screen.findByText('the page');
  await userEvent.setup().click(screen.getByRole('link', { name: 'slow page' }));
  expect(await screen.findByRole('progressbar', { name: 'Opening the page' })).toBeInTheDocument();
  expect(screen.getByText('the page')).toBeInTheDocument();
  arrive();
  expect(await screen.findByText('at last')).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

it('an unknown address says so, with a way home', async () => {
  openAt('/nowhere');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /home page/i })).toHaveAttribute('href', '/');
});
