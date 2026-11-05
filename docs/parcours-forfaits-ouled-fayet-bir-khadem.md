# Forfaits et réservations — Ouled Fayet et Bir Khadem

Le nouveau débit à la réservation concerne uniquement `center-1` (Bir Khadem) et `center-2` (Ouled Fayet).

## Utilisation par l’équipe

1. Dans le paiement, rechercher la cliente avec quelques lettres du prénom, du nom ou son téléphone. Sélectionner le résultat.
2. Choisir le pack, vérifier le montant reçu et laisser l’activation cochée pour ouvrir les crédits. Une activation seule ne constitue pas un paiement.
3. Planifier une prestation AQ8 ou Wonder. La réservation et le débit d’un crédit sont enregistrés ensemble. Si le créneau est complet ou le solde insuffisant, aucune réservation ni déduction n’est créée.
4. Valider la présence ne débite pas une deuxième séance, y compris lorsque la réservation avait consommé le dernier crédit du pack.
5. L’annulation par le manager restitue une seule fois le crédit effectivement débité et libère le créneau. Pour changer la cliente ou la prestation d’une réservation débitée, annuler puis recréer la réservation.

Une demande publique reste une pré-réservation jusqu’à son acceptation. L’acceptation utilise les crédits d’une cliente existante identifiée sans ambiguïté. Si la fiche ou le forfait manque, l’équipe doit d’abord vérifier le dossier et activer le forfait payé. Aucun forfait gratuit ni solde supposé n’est créé.

## Tarifs confirmés

| Offre | Prix |
|---|---:|
| 8 AQ8 + 1 Wonder | 15 000 DZD |
| 12 AQ8 | 22 000 DZD |
| 6 AQ8 + 2 Wonder | 22 000 DZD |
| 4 AQ8 + 4 Wonder | 26 000 DZD |
| 8 Wonder | 35 000 DZD |
| AQ8 à l’unité | 2 000 DZD |
| Wonder à l’unité | 7 000 DZD |

La composition des cinq packs est fixe. Les formules à l’unité permettent de choisir une quantité.

## Conservation des dossiers

Les nouveaux forfaits suivent les crédits AQ8 et Wonder séparément. Les anciens forfaits sans répartition conservent leur solde global : aucune consommation passée n’est inventée. Les rendez-vous historiques restent en lecture seule. Les paiements, abonnements et réservations déjà enregistrés ne sont pas migrés par cette livraison.

L’espace cliente utilise l’e-mail vérifié. Lorsqu’une ancienne fiche a été fusionnée, il suit uniquement un lien de fusion confirmé et réciproque vers la fiche active. Un même nom ou téléphone n’accorde jamais d’accès. Les cas ambigus restent à vérifier par le centre.

## Vérification

- `npm run test:booking` : recherche, montants, crédits par technologie et catalogue ciblé.
- `npm run audit:security` : contrôles d’accès et tests API sur émulateurs, dont paiement → activation → réservation → présence → annulation, concurrence et demandes publiques.
- `npm run build` : compilation, types et protections du cache des pages authentifiées.

Les tests utilisent uniquement le projet d’émulation `demo-aq8-security` et des identités fictives. Aucun paiement ni rendez-vous de test n’est créé en production.
