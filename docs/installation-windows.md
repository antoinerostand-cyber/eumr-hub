# Installation sur un PC Windows (guide pas à pas)

Durée : environ 45 minutes, surtout de l'attente. Tout reste sur votre ordinateur.

## 1. Installer Node.js
1. Allez sur https://nodejs.org et cliquez sur le bouton **LTS**.
2. Ouvrez le fichier téléchargé, cliquez sur **Next** à chaque écran, puis **Install** et **Finish**.

## 2. Installer PostgreSQL (la base de données)
1. Allez sur https://www.postgresql.org/download/windows/, puis cliquez sur **Download the installer**.
2. Choisissez la version **16** pour **Windows x86-64**.
3. Lancez l'installation en laissant tous les choix par défaut.
4. Quand un **mot de passe** est demandé, choisissez-en un **avec seulement des lettres et des chiffres**
   (par exemple `Methane2026`) et **notez-le**.
5. Laissez le port à **5432**. À la fin, **décochez « Stack Builder »** puis cliquez sur **Finish**.

## 3. Récupérer le code
1. Ouvrez https://github.com/antoinerostand-cyber/eumr-hub (connecté à votre compte).
2. Cliquez sur le bouton vert **Code**, puis sur **Download ZIP**.
3. Faites un clic droit sur le fichier téléchargé, choisissez **Extraire tout…**, puis comme destination `C:\EUMR`.
4. Vous obtenez un dossier `C:\EUMR\eumr-hub-main`.

## 4. Ajouter le classeur Excel
Copiez votre fichier `RP_EUMR_Implementation_Register.xlsx` dans `C:\EUMR\eumr-hub-main\data`.

## 5. Installer l'application
1. Dans `C:\EUMR\eumr-hub-main`, double-cliquez sur **setup-windows.cmd**.
   Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires**,
   puis sur **Exécuter quand même**.
2. Tapez le mot de passe PostgreSQL noté à l'étape 2, puis appuyez sur **Entrée**.
3. Attendez le message **INSTALLATION TERMINÉE** (5 à 10 minutes).

## 6. Utiliser l'application
1. Double-cliquez sur **start-windows.cmd**. Une fenêtre noire s'ouvre : **ne la fermez pas**.
2. Le navigateur s'ouvre sur http://localhost:3000. Si la page est vide, attendez 5 secondes et rechargez.
3. Connectez-vous avec l'identifiant `coordinator@example.org` et le mot de passe `local-demo-password`.
4. Pour arrêter l'application, fermez la fenêtre noire. Pour la relancer, refaites seulement l'étape 6.

Autres comptes de démonstration, avec le même mot de passe :
- `researcher@example.org` : chercheur.
- `contributor.b@example.org` : contributeur externe ; il ne voit volontairement rien.
- `admin@example.org` : administrateur ; il gère les comptes mais ne voit pas le contenu.

## 7. L'application est la référence (plus l'Excel)
- Modifiez le contenu **dans l'application** (bouton *Edit question* sur une question, *Edit issue* sur un enjeu,
  revue mensuelle…). Chaque modification est conservée avec l'ancienne valeur.
- Pour obtenir un Excel : menu **Reports** → **Download the register (.xlsx)**. Le fichier a les mêmes onglets et
  colonnes que le classeur v04.
- Pour voir ce qui a changé : menu **Changes**, choisissez une date.
- Ne réimportez pas un ancien Excel pour « mettre à jour » : l'import ne remplace jamais une modification faite
  dans l'application.

## 7 bis. Espace Charbon (Coal)
Copiez `RP_EUMR_Coal_Implementation_Register_v01_2026-11-30.xlsx` dans le dossier `data`, puis (une seule fois) :

```bash
npx tsx scripts/import.ts --file data/RP_EUMR_Coal_Implementation_Register_v01_2026-11-30.xlsx --commit
```

Le message doit finir par `Errors: 0`. Dans l'application, le bouton **Oil & Gas | Coal** en haut de l'écran change
d'espace : listes, graphiques, revue mensuelle et export Excel suivent ce choix.

## 8. Sauvegarder et restaurer
Sauvegarde (à faire régulièrement, et avant chaque mise à jour) — dans l'invite de commandes, dans le dossier
de l'application :

```bash
npm run db:backup
```

Trois fichiers sont créés dans le dossier `backups` : la sauvegarde (`.dump`), son empreinte (`.sha256`) et une
copie Excel. Copiez-les sur un support privé (pas par e-mail).

Restauration (remplace **toute** la base par la sauvegarde choisie) :

```bash
npx tsx scripts/restore.ts backups\eumr-AAAAMMJJTHHMMSSZ.dump --confirm
```

```bash
npm run db:migrate
```

Si `pg_dump` est introuvable, indiquez son dossier, par exemple :

```bash
set PG_BIN=C:\Program Files\PostgreSQL\17\bin
```

## En cas de problème
Faites une capture d'écran de la fenêtre noire et envoyez-la à Claude.
