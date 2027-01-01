import { Outlet, useLocation } from 'react-router-dom';
import { TopBar } from './TopBar';

// Layout shown on every page: the top bar, then the routed page in the content column. The landing page draws its own columns.
function App() {
  const { pathname }: { pathname: string } = useLocation();
  return (
    <>
      <TopBar />
      <main className={pathname === '/' ? undefined : 'st-main'}>
        <Outlet />
      </main>
    </>
  );
}

export default App;
