# StrategyTester — ce que fait le projet

Description de ce qui existe dans ce dépôt au 1er janvier 2027. Tout ce qui est écrit ici est codé ; ce que l'application ne fait pas est dit au § 7.

## 1. En bref

StrategyTester est une application web, avec une interface en anglais, **uniquement pour la crypto**, avec deux outils :

| Outil | La question à laquelle il répond |
|---|---|
| **Backtester** | « Qu'aurait donné ma stratégie sur le passé, frais compris ? » |
| **Memecoins** | « Que montrent les données de ce nouveau token Pump.fun, et quels sont ses signaux d'alerte ? » |

- L'application **n'envoie aucun ordre** et ne touche à aucun fonds. Elle ne demande ni clé privée, ni phrase de récupération, ni accès à un compte d'échange.
- Elle ne donne pas de conseil d'investissement. Un backtest décrit le passé, un score résume des mesures.
- Il faut un compte pour utiliser les deux outils (e-mail et mot de passe). Ce compte vit sur la même installation que l'application.
- Elle s'installe sur son propre ordinateur. Ce dépôt ne propose ni version en ligne, ni abonnement, ni application mobile.

## 2. Le backtester

### Comment ça se passe

1. On décrit sa stratégie avec une phrase, ou on choisit la stratégie prédéfinie.
2. On choisit le marché : actif, dates, taille des bougies, capital de départ, frais.
3. Le moteur rejoue la stratégie bougie par bougie sur l'historique.
4. On lit le rapport.

### Décrire sa stratégie avec une phrase

Exemple : « Long quand la SMA 10 croise au-dessus de la SMA 30 et que le RSI(14) est sous 70 ».

- Une IA qui tourne **en local** (Ollama) traduit la phrase en règle. Aucun service d'IA en ligne n'est appelé.
- La règle est vérifiée. Si elle est invalide, l'erreur est renvoyée à l'IA, avec 3 essais au maximum.
- La règle est affichée : **l'utilisateur la relit avant de lancer le test**.
- La règle peut être corrigée, ou écrite entièrement, au format JSON : l'outil fonctionne donc aussi sans IA.
- L'IA ne fait que traduire. Les calculs viennent du moteur, pas d'elle.

### Ce qu'une règle peut contenir

- **41 indicateurs**, dont SMA, EMA, RSI, MACD, bandes de Bollinger, stochastique, ATR, ADX, Aroon, CCI, MFI, OBV et SAR. Ils sont calculés avec la bibliothèque TA-Lib.
- **Les données de marché** : ouverture, plus haut, plus bas, clôture, volume, et des calculs entre valeurs.
- **Des conditions** : comparaison, croisement, valeur entre deux bornes, hausse ou baisse.
- **De la logique** : ET, OU, NON.
- **Deux sens** : achat (long) et, si on le souhaite, vente à découvert (short).

Le dossier `StrategyTester/schema/examples/` contient dix exemples : croisement de moyennes, retour à la moyenne avec le RSI, MACD filtré par la tendance, Bollinger avec volume, stochastique avec filtre de volatilité, cassure d'un plus haut confirmée par le volume, tendance filtrée par l'ADX, momentum, accumulation lue dans le volume, hausse dans le calme.

La stratégie prédéfinie est un croisement de deux moyennes mobiles, dont on règle les périodes.

### Les données

- Contrats perpétuels de **Hyperliquid** (BTC, ETH, kPEPE…).
- Bougies de 15 minutes, 1 heure, 4 heures ou 1 jour.
- La profondeur d'historique dépend de ce que Hyperliquid fournit. Si la période demandée commence trop tôt, l'application le dit au lieu de compléter.

### Le rapport

Capital final, courbe du capital, liste des trades, et sept chiffres :

| Chiffre | Ce qu'il dit |
|---|---|
| Rendement total | gain ou perte sur toute la période |
| CAGR | le même résultat ramené à un an |
| Sharpe | rendement comparé aux variations du capital |
| Max drawdown | plus forte baisse depuis un sommet |
| Trades gagnants | part des trades terminés en gain |
| Profit factor | total gagné divisé par total perdu |
| Trades | nombre de trades |

Le rapport montre aussi si le résultat est régulier : rendement de chaque mois et de chaque année, part de mois gagnants, rendement estimé sans le meilleur trade, temps passé en position, plus longue période sous un ancien sommet. La liste des trades se télécharge en CSV.

Il compare enfin la stratégie à **« acheter et garder »** : le même actif acheté au début et vendu à la fin, avec les mêmes frais. Un gain de 20 % ne dit rien si l'actif a pris 60 %.

Sur un contrat perpétuel, acheteurs et vendeurs à découvert se versent chaque heure un petit pourcentage, le *funding*. Le rapport montre **à part** ce que la stratégie aurait payé ou reçu et son rendement une fois ce coût compté, d'après les taux réels de Hyperliquid. Quand l'historique des taux manque ou est trop long à lire d'un coup, le rapport le dit au lieu d'afficher zéro.

### Comparer plusieurs actifs

Une même règle peut être testée sur 2 à 10 actifs à la fois. L'écran « Comparer » affiche un tableau triable, le rendement médian, la part d'actifs gagnants et la part d'actifs où la règle a fait mieux qu'« acheter et garder ». Un actif impossible à tester est signalé avec la raison, sans bloquer les autres.

L'écran rappelle un piège : choisir des actifs parce qu'ils sont très échangés aujourd'hui embellit le résultat.

### Combiner plusieurs stratégies

De 2 à 10 stratégies peuvent être testées sur le même actif, une par une puis ensemble : dix approches sont prêtes à l'emploi, et on peut ajouter la sienne. L'écran « Combiner » partage le capital à parts égales, trace la courbe commune à côté d'« acheter et garder » et montre à quel point les stratégies bougent en même temps (corrélation).

L'écran rappelle que des stratégies peu liées sur le passé peuvent quand même chuter ensemble.

### Tester la robustesse

Toutes les périodes d'une règle sont raccourcies et allongées de 10, 20 et 30 %, puis testées sur le même actif. L'écran « Test robustness » montre le résultat d'origine, la médiane, le pire cas et la part de variantes encore gagnantes. Un résultat qui s'effondre quand une moyenne passe de 30 à 27 jours a sans doute été ajusté au passé. Une période laissée à sa valeur par défaut n'est pas testée.

Le même écran teste aussi la règle, sans la changer, sur chaque moitié des dates, à côté de « acheter et garder ». Une règle qui ne gagne que sur une moitié doit peut-être son résultat au marché de ce moment-là.

### Investir régulièrement

L'écran « Invest regularly » rejoue des achats du même montant, tous les jours, toutes les semaines, toutes les 2 semaines ou tous les 30 jours, quel que soit le prix. Il montre l'argent versé, la valeur finale, le prix moyen payé, la pire perte par rapport à l'argent déjà versé et le rendement par an, où chaque achat compte depuis sa propre date. Le tout à côté de la même somme placée en une fois le premier jour.

### Ce qui rend le calcul sérieux

- **Pas de triche avec le futur** : une décision n'utilise que les bougies déjà connues, et elle est exécutée à l'ouverture de la bougie suivante.
- **Frais comptés à l'entrée et à la sortie**, et glissement de prix si on en saisit un.
- **Marché ouvert 24 h/24** : les chiffres annuels sont calculés sur 365 jours.
- Ces règles sont couvertes par des tests automatiques.

### Ce que le calcul simplifie

- Tout le capital est engagé à chaque position, une position à la fois, sans levier.
- Le *funding* des perpétuels est estimé à part : il ne change ni la courbe, ni le Sharpe, ni le drawdown, et les écrans de comparaison ne le montrent pas. Le glissement de prix est un pourcentage fixe choisi par l'utilisateur, à zéro par défaut.
- Chaque actif est testé séparément : pas de portefeuille qui répartit le capital entre plusieurs actifs.

## 3. L'outil memecoins

Il observe les nouveaux tokens de **Pump.fun** (Solana), en lecture seule.

| Écran | Ce qu'on y voit |
|---|---|
| **Tokens** | les nouveaux tokens détectés, du plus récent au plus ancien |
| **Page d'un token** | sa courbe de prix et son évolution, l'analyse, le passé de son créateur, les tweets vérifiés |
| **Opportunités** | les tokens qui ont passé les filtres, avec leur score, et la hype du marché |
| **Mes achats** | les achats des portefeuilles publics suivis, avec la dernière analyse de chaque token |
| **Paper** | des positions **simulées**, ouvertes et fermées par l'application |
| **Résultats** | le bilan de ces simulations |

### Les filtres

Un token est contrôlé sur son âge, l'argent réellement déposé, le nombre d'acheteurs différents, la part du créateur, les achats groupés au lancement, la part des dix plus gros détenteurs, les ventes du créateur, le glissement d'un achat simulé et les droits spéciaux restés actifs (création de nouveaux tokens, gel).

Le résultat est un statut : éligible à la simulation, surveillé, en quarantaine (données insuffisantes) ou rejeté. **Chaque raison est affichée.**

### Le score sur 100

| Partie | Points |
|---|---|
| Sécurité et absence de manipulation | 35 |
| Activité du marché | 30 |
| Répartition des détenteurs | 20 |
| Possibilité de revendre | 15 |

- Le détail des points est visible, avec un niveau de confiance selon la quantité de données mesurées.
- Une donnée manquante ne rapporte aucun point. Un risque critique plafonne le score.
- Les seuils et les poids sont des **hypothèses de départ** : ils n'ont pas démontré qu'ils prédisent un gain.

### La hype du marché

Une note sur 100 compare le moment présent à son propre passé : prix du SOL (40 points), nouveaux tokens par heure (30), volume moyen des tokens analysés (30). 50 correspond à un marché habituel. S'il manque de l'historique, aucune note n'est affichée.

### Le passé du créateur

Pour les autres tokens du même créateur, la page montre la part rejetée par les filtres, le score moyen et la part où il a vendu tôt. Elle dit aussi combien d'autres créateurs annoncent le même compte X. Sous 3 tokens connus, l'outil répond qu'il n'a pas assez de recul. Il ne connaît que ce qu'il a observé depuis sa mise en route, et ce passé ne change pas le score du token.

### La vérification de tweets

Pour un tweet associé à un token, l'outil regarde s'il existe, qui l'a écrit, s'il cite l'adresse exacte du token et si le compte en imite un autre. Le verdict est « authentique », « invérifiable », « douteux » ou « faux ou supprimé ». La vérification se demande depuis la page du token, en collant le lien du tweet. Seul un compte présent dans la liste de confiance de l'utilisateur peut donner « authentique ».

### La simulation (paper trading)

- Une position fictive par nouveau token. Réglages par défaut : 0,1 SOL, 5 secondes de délai, sortie à +50 %, à −25 % ou après 3 minutes.
- Les frais sont comptés. Une position impossible à évaluer est comptée à part, jamais comme un gain.

### Les contacts X

Chaque utilisateur peut enregistrer une liste de comptes X, un par un ou par import CSV. Un token dont le créateur annonce un de ces comptes est signalé. Ce n'est pas une preuve : n'importe qui peut annoncer le compte d'un autre.

## 4. À qui cela peut servir

| Profil | Usage concret | À savoir |
|---|---|---|
| **Débutant en trading** | tester une idée sans argent réel et comprendre le drawdown ou le poids des frais | il faut installer l'application |
| **Trader crypto actif** | vérifier une règle sur plusieurs périodes et plusieurs actifs, long et short, frais compris | pas de levier dans le calcul |
| **Amateur d'analyse technique** | combiner 41 indicateurs sans écrire de code | relire la règle proposée par l'IA |
| **Trader de memecoins** | voir les signaux d'alerte d'un nouveau token et la raison de chacun | un bon score n'est pas une garantie |
| **Personne qui suit des portefeuilles** | retrouver les achats d'adresses publiques avec l'analyse du token | lecture seule, aucune copie automatique |
| **Développeur** | utiliser les API documentées (Swagger) ou écrire une règle en JSON | dépôt public, sans licence déclarée |
| **Étudiant ou formateur** | montrer comment fonctionne un backtest et quels pièges il évite | textes de l'interface en anglais |
| **Créateur de contenu** | illustrer une stratégie avec une courbe et des chiffres | toujours citer la période, l'actif et les frais |

L'application ne convient pas à qui cherche un robot qui trade à sa place, des signaux d'achat, une promesse de gain, ou un outil pour les actions.

## 5. Ce qu'il faut pour l'utiliser

| Pour | Il faut |
|---|---|
| Se connecter (nécessaire pour tout le reste) | Node.js, Bun et une base MongoDB, pour le service des comptes |
| Le backtester | Node.js, Bun, un compilateur C++ avec CMake et vcpkg, une connexion internet |
| Décrire une stratégie avec une phrase | en plus : Ollama et un modèle installés sur la machine |
| La liste des nouveaux tokens | Node.js, Bun, Rust et une base MongoDB |
| Filtres, scores, passé des créateurs, simulation, suivi de portefeuilles, note de hype | en plus : une clé du service Helius (il existe un palier gratuit, avec des limites) |

L'installation demande d'être à l'aise avec un terminal. Lancement du backtester : `make run-accounts`, `make run-backend` et `make run-frontend` dans `StrategyTester/`, après configuration. Pour les memecoins : [`StrategyTester/memecoin/README.md`](StrategyTester/memecoin/README.md).

## 6. Comment c'est construit

```
 Navigateur (React, TypeScript)
   │
   ├─ compte ─────► API NestJS ─► MongoDB
   │
   ├─ backtester ─► API NestJS ─► moteur C++ (TA-Lib)
   │                   ├─► Hyperliquid : historique des prix
   │                   └─► Ollama : phrase → règle
   │
   └─ memecoins ──► API NestJS ─► MongoDB
                                    ▲
                        programme Rust ◄─ PumpPortal, Helius, X
```

- Le moteur de calcul est en C++ et l'analyse des tokens en Rust.
- Des tests automatiques et des contrôles de dépendances tournent sur GitHub Actions.
- Les deux outils sont indépendants : on peut utiliser l'un sans l'autre. Tous deux demandent au service des comptes si l'utilisateur est connecté.

## 7. Ce que l'application ne fait pas

- Aucun achat, vente, signature ou envoi de transaction.
- Aucune promesse ni prédiction de rendement.
- Pas de bourse classique ni de forex : le projet est conçu pour la crypto.
- Pas d'historique des backtests : un rapport n'est pas enregistré.
- La connexion avec Google ou Apple est codée, mais demande des clés que ce dépôt ne fournit pas.
- Pas de notification ni d'alerte.
- Ajouter un portefeuille à suivre se fait par l'API, pas depuis l'interface.
- Les parties qui dépendent de Helius sont couvertes par des tests, mais n'ont pas encore été utilisées avec une vraie clé.

## 8. Pour présenter le projet sans se tromper

**Formulations exactes**

- « Teste ton idée de stratégie crypto sur le passé, frais compris, avant de risquer de l'argent. »
- « Décris ta stratégie avec une phrase, relis la règle, lance le test. »
- « Vois pourquoi un nouveau token est rejeté, critère par critère. »
- « Aucune clé privée demandée, aucun ordre envoyé. »

**À ne jamais écrire**

- « Gagne de l'argent », « stratégie gagnante », « signaux fiables », « sans risque ».
- « L'IA trade pour toi » ou « l'IA prédit le marché ».
- « Repère les arnaques à coup sûr » : l'outil montre des signaux, il peut se tromper.
- « Open source » (aucune licence n'est déclarée), « disponible en ligne », « application mobile ».
- Un nombre d'utilisateurs, un témoignage ou une performance : ce dépôt n'en contient aucun.

**Réponses courtes**

| Question | Réponse |
|---|---|
| Est-ce que ça trade à ma place ? | Non. L'application analyse et simule, elle n'envoie aucun ordre. |
| Dois-je connecter mon portefeuille ? | Non. Le suivi utilise seulement une adresse publique. |
| Faut-il savoir coder ? | Pas pour décrire une stratégie. L'installation demande de savoir utiliser un terminal. |
| Un bon backtest veut-il dire que je vais gagner ? | Non. Il décrit le passé, pas l'avenir. |
| Mes stratégies partent-elles chez un fournisseur d'IA ? | Non, si Ollama tourne sur votre machine, comme prévu. |
| Quels marchés ? | Les contrats perpétuels de Hyperliquid et les nouveaux tokens Pump.fun. |

Trader des crypto-actifs peut faire perdre tout le capital engagé.
