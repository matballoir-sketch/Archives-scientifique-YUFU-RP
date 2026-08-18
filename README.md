# Brigade Scientifique — Archives V1.3

## Corrections V1.3

### 1. Tous les utilisateurs voient les mêmes rapports
Le site possède deux modes :

- **Mode partagé Supabase** : tous les membres et responsables utilisent la même base. Un rapport créé par une personne apparaît chez les autres lors de la synchronisation automatique (environ 2,5 s), ou immédiatement avec le bouton Actualiser.
- **Mode local de test** : les données sont stockées dans `localStorage` et ne peuvent pas être vues depuis un autre ordinateur/navigateur.

La V1.2 avait `apiUrl: ""` par défaut : si vous l'aviez mise en ligne ainsi, elle fonctionnait en local uniquement. La V1.3 l'indique maintenant clairement dans l'interface pour éviter toute confusion.

Pour activer le vrai partage, configurez `config.js` :

```js
window.BRIGADE_CONFIG = {
  apiUrl: "https://VOTRE-PROJET.supabase.co/functions/v1/archive-api",
  localModePasswords: { member: "science", responsable: "responsable" },
  localStorageKey: "yufu_brigade_scientifique_archives_v1",
  refreshIntervalMs: 2500
};
```

Puis :
1. Exécutez `supabase/schema.sql` dans Supabase SQL Editor.
2. Déployez `supabase/functions/archive-api/index.ts` comme Edge Function `archive-api`.
3. Ajoutez les secrets `MEMBER_PASSWORD` et `RESPONSABLE_PASSWORD`.
4. Mettez l'URL de l'Edge Function dans `config.js`.
5. Remettez les fichiers sur GitHub Pages.

### 2. Statut des membres
Lorsqu'un **Membre** crée un rapport :
- aucun menu de statut n'est disponible ;
- le statut est automatiquement **En attente** ;
- le navigateur envoie quand même `En attente` ;
- surtout, l'API Supabase force elle-même `En attente`, même si quelqu'un essaie de modifier la requête manuellement.

Pour une nouvelle archive créée par un Responsable, le statut initial reste également `En attente`. Un Responsable peut le changer ensuite en ouvrant une archive déjà enregistrée puis en cliquant sur **Modifier**.

## Catégories autorisées
- `laboratoire-principal`
- `développement-de-toxines`
- `analyses`
- `études-des-démons`
- `dossier-de-mission`
- `recherche-sur-les-lames`
- `équipements`

## Permissions
**Membre** : création + lecture de toutes les archives. Pas de modification, suppression, note ni commentaire.

**Responsable** : création + lecture, modification, changement de statut après création, suppression, notation et commentaires.

Chaque rapport conserve le nom de son créateur et le badge `Membre` ou `Responsable`.
