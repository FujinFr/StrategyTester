import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './common/styles/tokens.css'
import { ThemeProvider } from '@mui/material/styles'
import { muiTheme } from './common/styles/mui-theme'
import { shouldRetryRequest } from './common/api/http'
import App from './app/App.tsx'
import HomePage from './app/HomePage.tsx'
import BacktesterPage from './features/backtest/pages/BacktesterPage.tsx'
import ComparePage from './features/backtest/pages/ComparePage.tsx'
import PortfolioPage from './features/backtest/pages/PortfolioPage.tsx'
import ResultsPage from './features/backtest/pages/ResultsPage.tsx'
import RuleBacktestPage from './features/backtest/pages/RuleBacktestPage.tsx'
import { memecoinRoutes } from './features/memecoin/routes.tsx'

// construit l'arbre pour rediriger
/*
 "/"  => App.tsx (la landing pae : <nav> + <Outlet/>)
          ├─ index      => HomePage.tsx
          ├─ "backtest" => BacktesterPage.tsx  (le form)
          ├─ "backtest/rule" => RuleBacktestPage.tsx (Voie B : texte → règle)
          ├─ "backtest/compare" => ComparePage.tsx (une règle, plusieurs actifs)
          ├─ "backtest/portfolio" => PortfolioPage.tsx (plusieurs règles, un actif)
          └─ "results"  => ResultsPage.tsx     (les res)

- - */

// createBrowserRouter([...]) : je decris tes routes comme un tableau d'objets au lieu de JSX.
// cache + refetch des appels API (TanStack Query) : https://tanstack.com/query/latest/docs/framework/react/overview
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetryRequest } } })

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
      // Voie B : texte → règle (IA locale) → backtest
      { path: 'backtest/rule', element: <RuleBacktestPage /> },
      // la même règle sur plusieurs actifs
      { path: 'backtest/compare', element: <ComparePage /> },
      // plusieurs règles sur le même actif
      { path: 'backtest/portfolio', element: <PortfolioPage /> },
      { path: 'results', element: <ResultsPage /> },
      // module memecoin : toutes ses pages sous /memecoin (voir features/memecoin/routes.tsx)
      { path: 'memecoin', children: memecoinRoutes },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* <RouterProvider router={router}/> remplace l'ancien <App/> à la racine : c'est le routeur qui décide désormais quel composant monter selon l'URL.*/}
    <ThemeProvider theme={muiTheme}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
