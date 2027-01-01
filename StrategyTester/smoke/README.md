# Checks of a deployment

Asks the public address of a running deployment, as a browser would. Read only: it creates no account and stores nothing.

```
make smoke-deployment                                # http://localhost:5173
make smoke-deployment SMOKE_URL=https://my.host
```

It expects the whole application behind one address: the **built** front, `backend`, `accounts`, `memecoin-api` and their
database. The dev server of Vite is not supported (its files are not built), and a stack without one of the services fails.

It exits with an error when one check fails, so it can close a deployment job. It needs Node 22 and no package.

| Checked | What a failure usually means |
|---|---|
| pages open from a typed address | the proxy has no fallback to `index.html` |
| scripts and styles load | files missing from the front image |
| `index.html` is not kept in cache | visitors stay on the old version |
| `/api/accounts/health`, `/api/memecoin/health` | the service or its database is down |
| one protected route per API answers 401 | HTML: no proxy route. 503: wrong `ACCOUNTS_URL`. 404: the proxy cuts the path. 429: run twice in a minute, or `trust proxy` is off |
| the proxy does not serve `/metrics` | a route leads to the port meant for Prometheus (the port itself is not tried) |

Not checked: signing in, a real backtest, Ollama, the memecoin worker.
