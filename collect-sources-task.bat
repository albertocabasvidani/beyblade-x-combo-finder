@echo off
setlocal enabledelayedexpansion
REM Raccolta fonti: job `beyblade-collect` del dispatcher generale (soglia 07:30),
REM separato dalla pipeline (soglia 08:00) che gira subito dopo nella stessa coda.
REM
REM Perche' separato: collect:sources apre browser Chrome headed (Reddit/WBO/arca).
REM Quando uno di questi si chiude male porta con se' il .bat che lo ha lanciato:
REM nei log storici compare "collect:sources START" ma mai "END", e gli step
REM successivi (/judge-youtube, /update-combos) non partivano MAI. Risultato: il
REM database combo restava indietro in silenzio (buco 03/07 -> 18/07 recuperato a mano).
REM
REM La causa esatta non e' deterministica (37 log analizzati il 21/07/2026: la
REM correlazione con i singoli fetcher regge 30 volte su 37). Invece di inseguirla,
REM la raccolta e' isolata in un task suo: se muore, muore da sola e la pipeline
REM delle 08:00 elabora comunque le cache gia' presenti.
REM
REM Fonti che richiedono il browser visibile: Reddit riusa il login del profilo
REM .playwright-beyblade; WBO usa .playwright-wbo (dedicato, vedi fetch-wbo-eventi.ts) e puo'
REM chiedere il captcha Cloudflare. Per questo il task e' registrato con /it.

cd /d "%~dp0"

for /f "tokens=*" %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "TODAY=%%i"
if not exist logs mkdir logs
set "LOG=logs\collect-%TODAY%.log"

REM lock di un Chrome chiuso male: bloccherebbero l'apertura del profilo
del /q "%USERPROFILE%\.playwright-beyblade\SingletonLock" 2>nul
del /q "%USERPROFILE%\.playwright-beyblade\SingletonCookie" 2>nul
del /q "%USERPROFILE%\.playwright-beyblade\SingletonSocket" 2>nul
del /q "%USERPROFILE%\.playwright-wbo\SingletonLock" 2>nul
del /q "%USERPROFILE%\.playwright-wbo\SingletonCookie" 2>nul
del /q "%USERPROFILE%\.playwright-wbo\SingletonSocket" 2>nul

set REDDIT_HEADED=1
set WBO_HEADED=1
set ARCA_HEADED=1

call :log "=== COLLECT START ==="
call npm run collect:sources >> "%LOG%" 2>&1
set "RC=!errorlevel!"
call :log "=== COLLECT END exit=!RC! ==="
REM L'esito va restituito al dispatcher, che giudica il job dall'exit code. Prima il bat
REM usciva sempre 0: dal 14/09 al 12/11/2026 sei raccolte finite con exit 1 sono risultate riuscite.
endlocal & exit /b %RC%

:log
echo [%date% %time%] %~1
echo [%date% %time%] %~1>> "%LOG%"
goto :eof
