@echo off
setlocal
cd /d "%~dp0"
title Installation EUMR Knowledge Hub
echo.
echo === Installation EUMR Knowledge Hub (prototype prive, local) ===
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo ERREUR : Node.js n'est pas installe. Installez-le depuis https://nodejs.org puis relancez.
  goto :fail
)
if not exist "data\RP_EUMR_Implementation_Register.xlsx" (
  echo ERREUR : copiez le fichier RP_EUMR_Implementation_Register.xlsx dans le dossier "data" puis relancez.
  goto :fail
)
if not exist ".env" (
  echo Tapez le mot de passe PostgreSQL choisi pendant l'installation de PostgreSQL
  echo puis appuyez sur Entree. Il s'affichera en clair - c'est normal.
  set /p PGPASS=Mot de passe PostgreSQL : 
  call :writeenv
)
echo.
echo [1/6] Telechargement des composants (quelques minutes)...
call npm ci || goto :fail
echo [2/6] Creation de la base de donnees...
call npm run db:setup || goto :dbfail
echo [3/6] Creation des tables...
call npm run db:migrate || goto :fail
echo [4/6] Import du classeur Excel...
call npm run import -- --commit || goto :fail
echo [5/6] Creation des comptes de demonstration...
call npm run users:demo || goto :fail
echo [6/6] Preparation de l'application (1 a 2 minutes)...
call npm run build || goto :fail
echo.
echo ============================================================
echo  INSTALLATION TERMINEE.
echo  Double-cliquez maintenant sur start-windows.cmd
echo ============================================================
pause
exit /b 0

:writeenv
> .env echo DATABASE_OWNER_URL=postgres://eumr_owner:local-owner-pw@localhost:5432/eumr
>> .env echo DATABASE_URL=postgres://eumr_app:local-app-pw@localhost:5432/eumr
>> .env echo DATABASE_PUBLIC_URL=postgres://eumr_public:local-public-pw@localhost:5432/eumr
>> .env echo DATABASE_ADMIN_URL=postgres://postgres:%PGPASS%@localhost:5432/postgres
>> .env echo PUBLIC_SITE_ENABLED=false
>> .env echo AI_ENABLED=false
>> .env echo SESSION_TTL_HOURS=12
>> .env echo COOKIE_SECURE=false
exit /b 0

:dbfail
echo.
echo ERREUR de connexion a PostgreSQL. Verifiez que PostgreSQL est installe et le mot de passe.
echo Pour ressaisir le mot de passe : supprimez le fichier ".env" de ce dossier et relancez.
:fail
echo.
echo L'installation s'est arretee. Faites une capture de cette fenetre et envoyez-la a Claude.
pause
exit /b 1
