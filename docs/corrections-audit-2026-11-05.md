# Corrections CRM — 5 novembre 2026

Périmètre métier : Bir Khadem et Ouled Fayet. Validité commerciale confirmée : 45 jours. Les montants, historiques, compositions AQ8/Wonder et séances déjà enregistrées ne sont pas réécrits.

## Réservations et crédits

Les demandes publiques de ces deux centres sont en attente de confirmation, avec une place retenue. Une soumission anonyme ne débite jamais le forfait. Le manager vérifie l’identité et confirme avec un forfait payé et valide : une seule séance du bon type est alors déduite. Une annulation restitue au plus le crédit effectivement déduit et libère la place. Un déplacement ne débite pas une seconde fois. Le refus d’une demande libère sa place sans mouvement de crédit.

Création, confirmation, déplacement, annulation et refus passent par les opérations serveur authentifiées. Les écritures directes navigateur sur ces réservations et créneaux sont interdites. Les anciens identifiants de créneaux publics sont pris en charge lors de l’annulation. Les rapprochements d’identité restent limités au centre et les ambiguïtés sont signalées.

## Affichage et saisie

Soldes cumulés sur tous les forfaits valides, expiration calculée à 45 jours dans la fiche, la liste des clients, les forfaits et le portail. Les demandes en attente occupent aussi les indicateurs de capacité manager, sans apparaître comme des rendez-vous confirmés. Recherche par nom/téléphone, chargement différé du catalogue, saisie des séances à l’unité et conservation du montant saisi vérifiés par interactions DOM.

## Vérifications

Compilation de production Next.js, typage, tests métier et formulaires, tests Firestore/Auth/Storage et parcours API sur émulateurs. Treize régressions supplémentaires couvrent les contournements, l’isolation des centres, la concurrence, la confirmation, l’annulation et le déplacement. Audit npm complet et production sans vulnérabilité détectée après mise à jour des dépendances. Exécution alignée sur Node.js 24.

## Données nécessitant un rapprochement humain

Le contrôle en lecture seule a identifié quatre rendez-vous web récents sans marqueur de débit à Ouled Fayet. Le CRM les signale au rapprochement : vérifier les paiements et corrections papier avant toute régularisation. Aucun débit rétroactif automatique. Quatorze forfaits marqués actifs dans les données étaient expirés par leur date : leur affichage applique les 45 jours sans modifier leurs écritures. Le contrôle des créneaux publics déjà annulés ne trouve aucun créneau restant à réparer.

## Publication

Déploiement source Firebase puis règles Firestore. Le dépôt distant GitHub refuse actuellement l’écriture ; la publication Firebase ne constitue pas une synchronisation GitHub. Les preuves détaillées locales sont conservées dans le dossier d’audit ignoré, avec les données personnelles hors du dépôt.
