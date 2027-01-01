# Prochaines sessions (mis à jour le 04/11/2026)

> Archive : plan de la Voie B, entièrement livré. Ce qui reste est dans [`StrategyTester/TODO.md`](StrategyTester/TODO.md).

Fil choisi : **Voie B**, par le **raccourci** de `CLAUDE.md` § Reste à faire : la chaîne complète
avec 4 indicateurs écrits à la main, **avant** TA-Lib et le catalogue. Objectif : taper une phrase
à l'agent dans le front → JSON → C++ → courbe affichée.

```
  S1 ✅ ──── S2 ✅ ──── S3 ◄── ICI ── S4 ──────── S5 ──────── S6 ──────── S7 ──────── S8
  RuleStrat  garde-fous  SmaNode +    EMA/RSI/    parser      contrat v2  NestJS      serveur MCP
  + next     + tests     ÉQUIVALENCE  ATR nodes   JSON        (C ABI +    douanier    + agent
                         (le verrou)              nlohmann    koffi)      + backtest
                                                                          v2
  ├──────────── C++ (moteur) ────────────────────────────────────────┤├──── TS ─────────┤
```

Avant chaque session :

```
make test-engine    # 67 verifications, 0 echec(s)
make test-rules     # 132 verifications, 0 echec(s)
make test-guards    # 27 verifications, 0 echec(s)
```

Rappel permanent : la carte des fonctions de la partie touchée (vault Obsidian,
`Projects/StrategyTester/Fonctions/`) est à mettre à jour **dans la même session** que chaque fonction écrite.

---

## ✅ Session 1 — `RuleStrategy` : l'AST devient une `Strategy` (04/11/2026)

`engine/src/rules/rule_strategy.{hpp,cpp}`.

```
 ctor(long, short, candles)  → prepare() une fois, lookback_ = max(long, short)
 next(candles, i) const
   i < lookback_ ──► Flat · long && short ──► Flat · long ──► Long · short ──► Short · sinon Flat
```

Verrouillé par `test_rules.cpp` §§ RuleStrategy (table de vérité, short nul, chauffe = max,
`prepare` une seule fois). Points rencontrés : `if/else if` qui masquait « long ET short → Flat »,
ordre d'init des membres (C.47), double évaluation de `shortRule_`.

## ✅ Session 2 — Les garde-fous (04/11/2026)

Décisions (détail dans `CLAUDE.md` § Tranchées), verrouillées par `make test-guards` :

```
 cas                              décision                          où
 ────────────────────────────────────────────────────────────────────────────────
 enfant nul dans un nœud          C++ autorité → invalid_argument   ctor de chaque nœud
 AndOrNode < 2 operands           invalid_argument (minItems: 2)    ctor AndOrNode
 longRule nul                     invalid_argument                  ctor RuleStrategy
 lookback_ >= candles.size()      invalid_argument, msg explicite   ctor RuleStrategy
 next() sur d'autres bougies      logic_error (data()+size())       RuleStrategy::next
```

⚠️ Reporté à S6 : `api.cpp` ne construit pas encore de `RuleStrategy` → la traduction
`logic_error` → code d'erreur reste à faire.

---

## Session 3 — `SmaNode` + le test d'équivalence (le verrou) ◄── PROCHAINE

```
 Voie A                         Voie B
 SmaCrossover(10, 30)           RuleStrategy(
                                  long : cross(SMA(close,10), SMA(close,30), Above),
                                  short: cross(SMA(close,10), SMA(close,30), Below))
        │                                  │
        └──── bt.run(mêmes candles) ───────┘
                       ▼
          equity, trades, metrics IDENTIQUES (à 1e-12)
```

**`SmaNode` (ValueNode)** : enveloppe `st::sma`, **pas encore TA-Lib**.
- Fichiers : `engine/src/rules/indicators/sma/sma_node.{hpp,cpp}` (dossier à créer ; ajouter le `.cpp` aux
  deux `CMakeLists.txt`). Include de l'oracle : `"indicators/sma/sma.hpp"`.
- `prepare` : prépare `source` d'abord, précalcule la série une fois, lookback = **source + période - 1** (enfant en **série** → somme).
- `eval` : indexe seulement.
- Garde-fou dans la lignée de S2 : `source` nul / `période < 1` → `invalid_argument`.

**Concepts approchés**
- **Oracle de test** : `SmaCrossover` et `st::sma` ne se suppriment pas, ce sont eux qui disent « juste ».
- Composition du lookback (parallèle → `max`, série → somme) appliquée à un vrai indicateur.
- Sommes glissantes en O(n) vs recalcul O(n·p).
- Comparaison de flottants : tolérance absolue vs relative (vs ULP).
- **Attention** : Voie A en « croisement » vs « au-dessus » — vérifier ce que renvoie vraiment
  `SmaCrossover` (état ou événement ?) avant de choisir `CrossNode` ou `CompareNode`.
- **Attention bis** : le lookback de `CrossNode` (+1) peut décaler la première barre décidable
  d'une unité par rapport à la chauffe de `SmaCrossover` (`i < slow - 1`). Si les chiffres
  diffèrent d'un trade au début, c'est là qu'il faut regarder.

**Doc**
- Test oracle : https://en.wikipedia.org/wiki/Test_oracle
- Moyenne mobile, forme glissante : https://en.wikipedia.org/wiki/Moving_average#Simple_moving_average
- Comparer des flottants : https://randomascii.wordpress.com/2012/02/25/comparing-floating-point-numbers-2012-edition/
- Recherche : `differential testing reference implementation` · `floating point comparison relative epsilon`

**Fini quand** : une assertion d'équivalence dans `test_rules.cpp` passe, et casse si on
change une période d'un côté seulement.

---

## Session 4 — `EmaNode`, `RsiNode`, `AtrNode` : les 3 autres feuilles du raccourci

Toujours **écrits à la main**, sans TA-Lib. Même moule que `SmaNode` : `prepare` précalcule
la série entière, `eval` indexe.
Fichiers, même moule que `sma/` : `src/indicators/<nom>/<nom>.{hpp,cpp}` (fonction pure) et
`src/rules/indicators/<nom>/<nom>_node.{hpp,cpp}` (le nœud).

```
 nœud      lit                 source ?   lookback                     piège
 ───────────────────────────────────────────────────────────────────────────────────────
 EmaNode   valueNode source    oui        source + période - 1         amorçage (1re valeur = SMA)
 RsiNode   valueNode source    oui        source + période             1 barre de plus : il faut
                                                                         un DIFF (close[i]-close[i-1])
 AtrNode   high/low/close      NON        période                      True Range lit close[i-1]
                                                                         → +1 en barre 0 ?
```

- `AtrNode` n'a **pas** de `source` (multi-séries : il lit les `Candle` complètes) — décision
  actée dans `schema/README.md`.
- RSI et ATR utilisent le **lissage de Wilder** (≠ EMA classique : α = 1/n, pas 2/(n+1)).
  C'est la confusion n°1 ; TA-Lib suivra Wilder, donc les oracles de demain le vérifieront.
- Invariance à l'échelle des prix : RSI doit être identique sur `close` et `close × 1e-6`.

**Concepts approchés** : récurrences (EMA), amorçage d'une moyenne exponentielle, lissage de
Wilder, division par zéro du RSI (aucune baisse → RSI = 100, pas NaN).

**Doc**
- EMA : https://en.wikipedia.org/wiki/Moving_average#Exponential_moving_average
- RSI (Wilder) : https://en.wikipedia.org/wiki/Relative_strength_index
- ATR : https://en.wikipedia.org/wiki/Average_true_range
- Recherche : `wilder smoothing vs ema alpha` · `rsi calculation first average seed`

**Fini quand** : chaque nœud a ses valeurs exactes calculées à la main sur 8-10 bougies
dans `test_rules.cpp`, son lookback vérifié, et son test d'invariance d'échelle.

---

## Session 5 — Le parseur JSON (nlohmann) : JSON → AST

Une **seule** fonction récursive qui lit `type` (principe d'uniformité du schéma).

```
 parseBool(json) ──┬─ "and"/"or"  → AndOrNode(parseBool(operands[k])…)
                   ├─ "not"       → NotNode(parseBool(operand))
                   ├─ "gt"/"cross"… → CompareNode/CrossNode(parseValue(a), parseValue(b))
                   └─ inconnu     → invalid_argument("unknown bool node: …")
 parseValue(json) ─┬─ "const" → ConstNode · "field" → FieldNode
                   ├─ "sma"/"ema"/"rsi"/"atr" → …(parseValue(source ?? close), période)
                   └─ inconnu (indicateur pas encore écrit) → invalid_argument
 parseRule(json)  → { long: parseBool(...), short: optional → nullptr }
```

- Ajouter nlohmann/json au build CMake (FetchContent ou vcpkg — **échafaudage**, je peux le faire).
- Les défauts du schéma (`source` absent → `close`) sont appliqués **ici**, pas dans les nœuds.
- Les erreurs du parseur sont des `invalid_argument` → les gardes de S2 et le parseur parlent
  le même langage, `api.cpp:144` les traduit déjà.
- Test : les 5 fichiers de `schema/examples/` doivent se parser (ceux qui n'utilisent que
  les 4 indicateurs écrits) ; un JSON au `type` inconnu doit lever, pas crasher.

**Concepts approchés** : descente récursive, *factory* (`type` → constructeur), `json::at`
(lève) vs `operator[]` (insère en silence sur un objet non-const !), profondeur de récursion
bornée (un JSON hostile de 10 000 niveaux → débordement de pile).

**Doc**
- nlohmann/json : https://json.nlohmann.me/ (pages `at`, `contains`, exceptions)
- Recherche : `nlohmann json at vs operator[] exception` · `recursive descent parser factory pattern c++`

**Fini quand** : `SmaCrossover(10,30)` écrit en JSON, parsé, puis backtesté, redonne les
**mêmes chiffres** que le test d'équivalence de S3.

---

## Session 6 — Contrat v2 : la règle JSON traverse koffi

```
 v1 (garde)   run_backtest(candles, n, strategy_id, params, …)          ← Voie A, inchangé
 v2 (ajout)   run_backtest_rule(candles, n, const char* rule_json, …)   ← Voie B
                         │
                         ├─ marshalling candles in / equity·trades·metrics out  ← PARTAGÉ avec v1
                         └─ construction : parseRule(json) → RuleStrategy       ← seul morceau neuf
```

- `engine_api.h` : nouvelle signature (source de vérité) → miroirs TS
  (`engine.interface.ts`, `native-engine.provider.ts`).
- `api.cpp` : **extraire** le marshalling commun en une fonction, pour que v1 et v2 ne
  diffèrent que par la construction de la stratégie (couture Voie B de `CLAUDE.md`).
- `catch (const std::logic_error&)` : couvre `invalid_argument` ET la garde « autres bougies ».
  Quel code ? (`ST_ERR_USER_VALUE_INCORRECT` pour un mauvais JSON, `ST_INTERNAL_ERROR` pour un
  mauvais usage — à trancher.)
- Côté koffi : une `string` JS → `const char*` (UTF-8, durée de vie pendant l'appel synchrone).
- Profiter de la session pour trancher la **troncature silencieuse** des trades (dette `max_trades`).

**Doc**
- koffi, strings : https://koffi.dev/input#strings
- Recherche : `koffi pass string const char* utf8` · `c abi versioning add function vs change signature`

**Fini quand** : un test Jest (`backend/test/engine/`) envoie le JSON de S5 et retrouve les
chiffres de `EngineBridgeTest` (40,13 %, 11 trades).

---

## Session 7 — NestJS : le douanier + `/api/backtest` v2

Avec le revirement agent + MCP (`TODO.md`), il n'y a **plus** de `/api/strategy/parse` ni de
client Ollama dans NestJS. Reste le rôle de **douanier**.

```
 POST /api/backtest  { rule: <JSON>, symbol, from, to }
   controller ── ValidationPipe (DTO) ──► service
                                           ├─ validateRule(rule)  ← JSON Schema (ajv) + règles
                                           │     sémantiques : indicateurs connus, périodes saines
                                           ├─ marketData.getCandles(...)   (Hyperliquid — 503 tant que vide)
                                           └─ engine.runRule(candles, JSON.stringify(rule))
```

- `validateRule` est **la** fonction que l'outil MCP `validate_rule` appellera en S8 : elle
  doit renvoyer des erreurs **précises et lisibles par une IA** (chemin JSON + raison).
- Le schéma `schema/strategy-rule.schema.json` est chargé tel quel (un seul document, trois
  consommateurs).
- Rappel archi : la validation est de la logique → `services/`, jamais dans le controller.

**Doc**
- ajv : https://ajv.js.org/ (draft 2020-12, `allErrors`, format des erreurs)
- Recherche : `ajv draft 2020-12 nestjs pipe` · `ajv error instancePath human readable`

**Fini quand** : tests e2e — règle valide → 200 + métriques ; règle invalide → 400 avec le
chemin fautif ; indicateur inconnu → 400 (pas 500).

---

## Session 8 — Le serveur MCP + l'agent

```
 front (fenêtre agent) ──message──► AGENT ──outils MCP──► serveur MCP ──► services NestJS
                                      │                     ├─ validate_rule(rule)
                                      │ traduit             ├─ run_backtest(rule, symbol, from, to)
                                      │ texte → JSON        └─ list_indicators()
                                      └─ boucle : validate_rule KO → corrige → rappelle (2-3 essais)
```

- **À trancher en début de session** (voir `TODO.md` § Revirement) : quel modèle fait tourner
  l'agent · le serveur MCP dans un module Nest ou en process séparé · transport front ↔ agent.
- Les outils MCP sont **minces** : ils délèguent aux services de S7, comme un controller.
  Aucune règle métier dans un outil.
- `list_indicators()` lit le schéma : l'agent ne doit jamais inventer un indicateur.

**Doc**
- MCP : https://modelcontextprotocol.io/ (spec, SDK TypeScript `@modelcontextprotocol/sdk`)
- Recherche : `mcp typescript sdk server tools nestjs` · `mcp tool input schema zod`

**Fini quand** : depuis un client MCP, la phrase « croisement SMA 10 / SMA 30, long seulement »
produit un JSON valide et un backtest, avec au moins une correction automatique observée.

---

## Après ces 8 sessions

- **S9 — front** : la fenêtre agent (remplace le chat prévu), aperçu de la règle, confirmation,
  affichage du résultat (`EquityChart` vide → `shared/ui/TimeSeriesChart`).
- Puis le **remplissage du catalogue** : TA-Lib (vcpkg, CMake, Dockerfiles, `outBegIdx`), les
  ~40 adaptateurs. `st::sma` / `SmaNode` servent d'oracles pour `TA_SMA`.
- En parallèle, indépendant : la source **Hyperliquid** (`market-data.repository.ts`), sans
  laquelle `/api/backtest` répond 503.
