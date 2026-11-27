@echo off
cd /d "%~dp0"
title EUMR Knowledge Hub - NE PAS FERMER CETTE FENETRE
echo.
echo  L'application demarre. Votre navigateur va s'ouvrir sur http://localhost:3000
echo  Identifiant : coordinator@example.org    Mot de passe : local-demo-password
echo  Pour arreter l'application : fermez cette fenetre.
echo.
start "" cmd /c "timeout /t 6 >nul & start http://localhost:3000"
call npm start
pause
