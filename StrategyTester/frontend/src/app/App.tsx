import { Outlet } from 'react-router-dom';
import { TopBar } from './TopBar';

// Layout shown on every page: the top bar, then the routed page in the content column.
function App() {
  return (
    <>
      <TopBar />
      <main className="st-main">
        <Outlet />
      </main>
    </>
  );
}

export default App;
