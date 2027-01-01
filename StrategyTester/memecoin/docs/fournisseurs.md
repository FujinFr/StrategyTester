# Services externes

Aucun n'est payant par défaut. Prix et limites relevés en décembre 2026 : à revérifier avant de s'y fier.

| Service | Sert à | Clé | Limite ou coût | Si le service se tait |
|---|---|---|---|---|
| PumpPortal (websocket) | nouveaux tokens | non | une seule connexion à la fois ; les trades y sont payants, donc pas utilisés | reconnexion de 1 à 60 s, et après 120 s de silence |
| Helius websocket | courbe de chaque nouveau token | oui | 2 crédits pour 100 000 octets reçus | reconnexion ; le trou reste un trou |
| Helius RPC | trades des tokens prometteurs | oui | 10 crédits pour 100 transactions | verdict sur la courbe seule, donc « quarantaine » |
| Helius webhooks | achats des portefeuilles suivis | oui | 1 crédit par événement, 100 par lecture ou changement du webhook | nouvel essai de 2 min à 1 h ; un refus attend un changement de la liste |
| Telegram (bot) | alertes : token approuvé, achat d'un portefeuille suivi | oui | gratuit ; 20 messages par minute dans un groupe, donc un toutes les 3 s | 5 essais, puis l'alerte est perdue ; rien n'est envoyé après 10 min |
| X oEmbed | auteur et texte d'un tweet | non | quota non publié : 1 s entre deux demandes | 5 essais, puis « invérifiable » |
| Passerelle IPFS (Filebase) | compte X et tweet annoncés par un token | non | 200 demandes par minute | 5 essais pour un tweet, 60 pour un achat |

## Budget Helius

Le palier gratuit donne 1 million de crédits par mois et 10 requêtes par seconde.

```
 HELIUS_MONTHLY_CREDITS    1 000 000
   ├─ ANALYSIS_MONTHLY_CREDITS 400 000   trades
   ├─ RETURNS_MONTHLY_CREDITS  100 000   prix relus après le verdict (~90 000 au plus, calculés)
   └─ le reste                 500 000   courbes (~380 000 mesurés)
 hors budget : webhooks, à compter en plus
```

Budget dépassé : les courbes sont suivies 60 s au lieu de 190 s, et les trades ne sont plus lus.
Les webhooks ne sont pas comptés : un portefeuille très actif, ou un robot, consomme un crédit par transaction.

## Sources

- <https://www.helius.dev/docs/billing/credits.md>
- <https://www.helius.dev/docs/billing/rate-limits.md>
- <https://www.helius.dev/docs/webhooks.md>
- <https://pumpportal.fun/data-api/real-time>
- <https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this>
