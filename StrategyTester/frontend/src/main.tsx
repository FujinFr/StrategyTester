import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import HomePage from './pages/HomePage.tsx'
import BacktesterPage from './pages/BacktesterPage.tsx'
import ResultsPage from './pages/ResultsPage.tsx'

// construit l'arbre pour rediriger
/*
 "/"  => App.tsx (la landing pae : <nav> + <Outlet/>)
          ├─ index      => HomePage.tsx
          ├─ "backtest" => BacktesterPage.tsx  (le form)
          └─ "results"  => ResultsPage.tsx     (les res)

- - */

// createBrowserRouter([...]) : je decris tes routes comme un tableau d'objets au lieu de JSX.
const router = createBrowserRouter([
  {
    // au chemin "/" ==> App (de App.tsx)
    path: '/', // le préfixe commun à TOUT le bloc
    element: <App />, // le LAYOUT (nav + <Outlet/>) : toujours monté
    children: /* les pages qui remplissent l'<Outlet/> du layout */
    [
      // index: true = page par defaut
      { index: true, element: <HomePage /> },
      // les autres pages disponibles (quiremplaceront l'outlet dans App (element: ))
      { path: 'backtest', element: <BacktesterPage /> },
      { path: 'results', element: <ResultsPage /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* <RouterProvider router={router}/> remplace l'ancien <App/> à la racine : c'est le routeur qui décide désormais quel composant monter selon l'URL.*/}
    <RouterProvider router={router} />
  </StrictMode>,
)
