# Schéma des règles — Voie B

`strategy-rule.schema.json` est **un document, trois consommateurs** :

```
                    ┌─────────────────────┐
                    │ strategy-rule.      │
                    │ schema.json         │
                    └──────────┬──────────┘
          ┌────────────────────┼────────────────────┐
          ▼                    ▼                    ▼
   prompt de l'IA        validateur Java      parseur C++
   (Ollama)              (douanier)           (nlohmann/json)
   "génère du JSON       "je refuse si        "je construis
    conforme à ceci"      non conforme"        l'AST et j'évalue"
```

Toute modification doit rester cohérente sur les trois. C'est la règle des « types miroirs » du `CLAUDE.md`, appliquée à un document au lieu d'un struct.

---

## Le principe retenu : uniformité

**Tout est un nœud, et tout nœud a la même forme :**

```json
{ "type": "<nom>", ...paramètres }
```

Il n'y a pas de cas particulier. Une constante est un nœud, un champ de bougie est un nœud, un indicateur est un nœud, une condition est un nœud.

Conséquence côté C++ : le parseur est une **seule** fonction récursive qui lit `type`, choisit une classe, et rappelle récursivement sur les enfants. Pas de branche « si c'est un nombre nu, alors… ».

```
   AVEC uniformité                    SANS uniformité
   ───────────────                    ───────────────
   "right": {"type":"const",          "right": 30
             "value":30}
                                      → le parseur doit tester :
   → le parseur lit toujours            est-ce un objet ? un nombre ?
     un objet avec un "type"            une chaîne ? → 3 chemins
```

C'est plus verbeux à écrire à la main. Mais **ce n'est pas un humain qui l'écrit** — c'est une IA ou un constructeur visuel. La verbosité ne coûte rien ; l'ambiguïté, si.

---

## Les trois familles

```
        valueNode  ──────► produit un NOMBRE à la barre i
            │
            ├── const, field                    (feuilles)
            ├── add, sub, mul, div              (arithmétique)
            └── sma, rsi, macd, atr, …          (indicateurs TA-Lib)

        boolNode   ──────► produit un BOOLÉEN à la barre i
            │
            ├── gt, lt, gte, lte, eq, neq       (comparaison)
            ├── crosses_above, crosses_below    (croisement)
            ├── between, rising, falling        (autres conditions)
            └── and, or, not                    (logique)

        racine     ──────► long : boolNode
                           short : boolNode (optionnel)
```

Le typage est porté par le schéma lui-même : `long` attend un `boolNode`. Mettre `{"type":"sma"}` dans `long` est **rejeté à la validation**, avant même d'atteindre le C++.

---

## Catalogue des indicateurs (TA-Lib)

Bibliothèque retenue : **[TA-Lib](https://ta-lib.github.io/)** — BSD-3-Clause, ~200 indicateurs, port vcpkg `talib` v0.7.1, supporté sur `linux | osx | windows`.

### Série unique (champ `source` optionnel, défaut `close`)

| `type` | TA-Lib | Paramètres |
|---|---|---|
| `sma` `ema` `wma` `dema` `tema` `trima` `kama` | `TA_SMA` … | `period` |
| `linearreg` `stddev` `max` `min` `sum` | `TA_LINEARREG` … | `period` |
| `rsi` `roc` `rocp` `mom` `cmo` `trix` | `TA_RSI` … | `period` |
| `macd` | `TA_MACD` | `fast_period` `slow_period` `signal_period` · `output`: `macd`\|`signal`\|`hist` |
| `bbands` | `TA_BBANDS` | `period` `stddev_up` `stddev_down` · `output`: `upper`\|`middle`\|`lower` |
| `stochrsi` | `TA_STOCHRSI` | `period` (14) `fastk_period` (5) `fastd_period` (3) · `output`: `k`\|`d` |

`source` étant un `valueNode`, `SMA(RSI(14), 5)` s'exprime naturellement — et `SMA(ATR(14), 50)` aussi (exemple 05).

**Pourquoi `stochrsi` est ici et non avec `stoch` ?** `TA_STOCHRSI` lit **une seule série** (le RSI de `source`) : il n'a besoin ni de `high` ni de `low`, et ses paramètres sont `period`/`fastk_period`/`fastd_period` (défauts TA-Lib 14/5/3), pas `slowk`/`slowd`.

### Multi-séries (lisent OHLCV directement, **pas** de `source`)

| `type` | TA-Lib | Paramètres |
|---|---|---|
| `atr` `natr` `adx` `adxr` `cci` `willr` `dx` | `TA_ATR` … | `period` |
| `trange` | `TA_TRANGE` | *aucun* (refusé si `period` est présent) |
| `stoch` | `TA_STOCH` | `fastk_period` `slowk_period` `slowd_period` · `output`: `k`\|`d` |
| `aroon` | `TA_AROON` | `period` · `output`: `up`\|`down`\|`osc` |
| `obv` | `TA_OBV` | *aucun* (lit `close` en dur, pas de `source`) |
| `ad` | `TA_AD` | *aucun* |
| `adosc` | `TA_ADOSC` | `fast_period` (3) `slow_period` (10) |
| `mfi` | `TA_MFI` | `period` |
| `avgprice` `medprice` `typprice` `wclprice` | `TA_AVGPRICE` … | *aucun* |
| `sar` | `TA_SAR` | `acceleration` `maximum` |
| `ultosc` | `TA_ULTOSC` | `period1` `period2` `period3` |

**Pourquoi cette séparation ?** Un `source` sur `ATR` n'aurait pas de sens : l'ATR a besoin de `high`, `low` **et** `close` simultanément. C'est exactement ce que dit le `CLAUDE.md` : *« next reçoit les Candle complètes et extrait lui-même la série pertinente »*.

### Indicateurs multi-sorties

`macd`, `bbands`, `stoch`, `stochrsi`, `aroon` produisent plusieurs séries. Le champ `output` en sélectionne une — de sorte qu'ils restent **un seul `valueNode`**, comme tous les autres.

```json
{"type": "macd", "output": "macd"}      ← la ligne MACD
{"type": "macd", "output": "signal"}    ← sa ligne de signal
```

Un croisement MACD s'écrit donc comme n'importe quel croisement (exemple 03).

---

## Les opérateurs, et pourquoi ceux-là

Le jeu a été choisi en écrivant **cinq stratégies réelles** (dossier `examples/`, 01 à 05) et en ne gardant que ce qu'elles exigent :

| Opérateur | Nécessité démontrée par |
|---|---|
| `crosses_above` / `crosses_below` | croisement SMA (ex. 01), croisement MACD (ex. 03), stochastique (ex. 05) |
| `gt` `lt` `gte` `lte` | seuils RSI (ex. 02), cassure de bande (ex. 04), plus haut de 20 bougies (ex. 06) |
| `and` **n-aire** | filtre de tendance (ex. 03), 4 conditions simultanées (ex. 05) |
| `not` | filtre de volatilité inversé (ex. 05) |
| `between` | zone de survente bornée (ex. 05) |
| `rising` / `falling` | pente d'une moyenne longue (ex. 05) |
| `mul` (arithmétique) | « volume > 1,5 × sa moyenne » (ex. 04), « ATR > 2 × sa moyenne » (ex. 05) |

Les exemples 07 à 10 n'ajoutent aucun opérateur : ils donnent dix approches différentes à combiner (tendance avec ADX, momentum, accumulation lue dans l'OBV, hausse dans le calme).

**`and` / `or` sont n-aires** (`operands`, 2 à 16) : `A ET B ET C` s'écrit en un seul nœud au lieu de trois imbriqués. Un arbre plus plat est plus facile à produire pour une IA et plus lisible dans un constructeur visuel.

⚠️ **`eq` sur des flottants** : deux moyennes mobiles ne sont jamais exactement égales. L'opérateur existe (pour comparer un `output` entier), mais `between` avec une tolérance est presque toujours le bon choix.

---

## Sémantique à respecter dans l'implémentation

Ces règles ne sont pas exprimables en JSON Schema — elles doivent être tenues par le C++ :

1. **Croisement = un seul instant.** `crosses_above(a, b)` est vrai **uniquement** sur la barre où `a` passe au-dessus de `b` (`a[i-1] <= b[i-1]` et `a[i] > b[i]`), pas tant que `a > b`.
2. **Long et short simultanés → Flat.** Si les deux sous-arbres sont vrais sur la même barre, le moteur renvoie `Flat`. Règle déterministe, aucun arbitrage implicite.
3. **`short` absent → la stratégie ne short jamais.**
4. **`source` absent → `{"type":"field","name":"close"}`.**
5. **MACD : `fast_period < slow_period`.** JSON Schema ne compare pas deux champs entre eux ; le C++ refuse `fast_period >= slow_period` (TA-Lib les inverserait en silence), erreur code 5 avec le chemin du nœud.
6. **`aroon.output = osc` = `up − down`** (définition de `TA_AROONOSC`).
7. **Refus explicites** (erreur code 5 → 400 avec le chemin du nœud). TA-Lib *accepterait* ces cas sans rien dire, or la règle exécutée doit être celle demandée :
   - **SAR** : `acceleration > maximum` est refusé ; TA-Lib ramènerait l'accélération au maximum en silence ;
   - **ULTOSC** : les périodes doivent être strictement croissantes (`period1 < period2 < period3`) ; TA-Lib les trierait en silence ;
   - **ADOSC** : `fast_period >= slow_period` est refusé ; TA-Lib calculerait tel quel avec les rôles inversés, donc un signe opposé.

   Les bornes de SAR (`acceleration > 0`, `maximum > 0`, tous deux `≤ 1`) sont un choix du schéma : TA-Lib accepte 0 et 1.5. Le C++ fait autorité et applique les mêmes bornes.
8. **Minimum des périodes.** Le schéma applique, champ par champ, le minimum du moteur (identique à celui de TA-Lib, mesuré en appelant chaque `TA_xxx` avec une période de 0 à 4). Minimum 2 : `rsi`, `cmo`, `linearreg`, `stddev`, `max`, `min`, `sum`, `adx`, `adxr`, `cci`, `willr`, `dx`, `mfi`, `aroon.period`, `bbands.period`, `stochrsi.period`, `macd.fast_period`/`slow_period`, `adosc.fast_period`/`slow_period` ; minimum 1 pour tout le reste (`sma`, `ema`, `atr`, `roc`, `signal_period`, `ultosc`, `stoch`…). Sinon l'IA produirait une règle « valide » que le moteur refuserait au backtest. Forme retenue : un `$defs/period2` (minimum 2) et les indicateurs de minimum 2 regroupés dans leurs propres blocs (`v_windowStatistic`, `v_boundedOscillator`, `v_directional`) ; ailleurs `"minimum": 2` à côté du `$ref`. **Une seule source de vérité** : `schema/period-minimums.json` (type → champ → `min` → `max` → `fichier:ligne` du moteur). `min` et `max` sont les bornes **réelles** : la plus petite et la plus grande valeur qu'une règle valide accepte. Un champ lié à un voisin par un ordre (`macd`/`adosc` : `fast_period < slow_period` ; `ultosc` : `period1 < period2 < period3`) a des bornes plus serrées que `1..5000` : `slow_period` commence à 3 (car `fast_period >= 2`), `fast_period` s'arrête à 4999 (car `slow_period <= 5000`), `ultosc` va de 1..4998, 2..4999, 3..5000. La colonne `neighbour` donne les champs voisins qui rendent `min` **et** `max` atteignables ; les deux tests la fusionnent dans le noeud, donc aucune ligne n'a de cas spécial. Deux tests la lisent : `rule-validator.spec.ts` (le schéma refuse min-1 et max+1, accepte min et max, et la table couvre chaque champ numérique borné des blocs `v_*` et `c_*`) et `engine/tests/test_parser.cpp` (le moteur refuse min-1 et max+1 avec le code 5, accepte min et max). Changer une borne = le moteur, cette table et le schéma ensemble : les deux tests rougissent sinon.
9. **Anti-look-ahead.** Chaque nœud n'évalue qu'à partir des bougies jusqu'à `i`. C'est le contrat unique `eval(candles, i)` du `CLAUDE.md` — et `test_asserts.cpp` sait déjà le vérifier (test 3).

---

## La chauffe

Le nombre de barres à ignorer dépend de l'arbre entier, pas d'un seul indicateur.

```
   SMA(ATR(14), 50)   →  il faut 14 barres pour le premier ATR,
                         puis 50 ATR pour la première SMA
                      →  ~63 barres, pas 50
```

**Partage des rôles :**

- **Java (douanier)** parcourt l'arbre, collecte les entiers de période et vérifie qu'aucune n'excède le nombre de bougies disponibles. C'est une borne de bon sens, pas le calcul exact.
- **C++ (autorité)** calcule la vraie chauffe : chaque nœud expose son `lookback`, un parent additionne le sien à celui de ses enfants. Le moteur renvoie `Flat` tant que `i < lookback_racine`.

Rappel `CLAUDE.md` : le test porte sur **`i` vs la période**, jamais sur la valeur calculée — sinon ça casse sur les prix faibles.

---

## Ajouter un indicateur

```
   1. schema  →  ajouter le nom dans l'enum du groupe qui convient
   2. C++     →  1 cas dans la fabrique de nœuds + l'appel TA_xxx
   3. front   →  1 entrée dans le catalogue du constructeur visuel
```

Les groupes du schéma (`v_movingAverage`, `v_oscillator`, `v_volatility`…) existent pour que l'ajout d'un indicateur à paramètres identiques soit **un mot dans un `enum`**, pas un nouveau bloc — à minimum de période identique (règle 8) : un indicateur de minimum 2 va dans `v_windowStatistic`, `v_boundedOscillator` ou `v_directional`.

---

## Valider

```bash
cd StrategyTester/schema

# les exemples doivent tous passer
npx ajv-cli@5 validate --spec=draft2020 -s strategy-rule.schema.json -d "examples/*.json"
```

État vérifié le 14/08/2026 : **5 exemples valides**, et 10 règles volontairement fautives toutes refusées —
version absente ou mauvaise, indicateur inconnu, `period` à 0, `period` à 999999 (hallucination d'IA),
`valueNode` là où un `boolNode` est attendu, faute de frappe `periode`, `and` à un seul opérande,
`macd` sans `output`, `trange` avec un `period` parasite.

⚠️ Depuis la vague catalogue (10/12/2026) : un bloc `$defs` par indicateur dès que les champs diffèrent — `v_trange`, `v_obv`, `v_ad`, `v_adosc`, `v_mfi` (au lieu de `v_volume`, et `trange` sort de `v_volatility`).

---

## Intégration TA-Lib (à venir)

```
   vcpkg install talib          # port "talib" v0.7.1, BSD-3-Clause
```

**Contrainte non négociable** (`CLAUDE.md`) : l'adaptateur TA-Lib doit respecter le contrat unique
`eval(const std::vector<Candle>&, int i)` — décision jusqu'à `i` seulement — et rester une **feuille
`ValueNode`** réutilisable. TA-Lib est une *source de calcul*, jamais une porte d'entrée à de la
logique de signal.

⚠️ Piège d'API : les fonctions TA-Lib calculent sur un **tableau entier** et renvoient un décalage
(`outBegIdx`) plutôt qu'une valeur à un indice. L'adaptateur devra soit précalculer la série
complète une fois par backtest et l'indexer ensuite (recommandé, et cohérent avec la mémoïsation
prévue), soit appeler TA-Lib par fenêtre — beaucoup plus lent.

Bénéfice annexe : **vcpkg est un écosystème supporté par Dependabot**. Ajouter un
`package-ecosystem: "vcpkg"` dans `.github/dependabot.yml` suivra les mises à jour de TA-Lib
comme celles de npm et Gradle.
