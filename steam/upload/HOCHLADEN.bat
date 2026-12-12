@echo off
chcp 65001 >nul
title Banana Mountain - Steam-Upload
cd /d "%~dp0"
echo ==============================================
echo   Banana Mountain auf Steam hochladen
echo ==============================================
echo.
echo Die Zahlen findest du auf partner.steamgames.com
echo unter deinem Spiel - "SteamPipe" - "Depots".
echo.
set /p APPID=App-ID (z.B. 3456780): 
set /p DEPOT=Windows-Depot-ID (meist App-ID + 1): 
set /p STEAMUSER=Dein Steam-Partner-Benutzername: 
if not exist "BananaMountain-win32-x64\BananaMountain.exe" if not exist "BananaMountain-win32-x64" (
  echo FEHLER: Der Ordner BananaMountain-win32-x64 fehlt neben dieser Datei.
  pause & exit /b 1
)
if not exist "steamcmd\steamcmd.exe" (
  echo Lade SteamCMD von Valve herunter ...
  powershell -NoProfile -Command "Invoke-WebRequest https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip -OutFile steamcmd.zip; Expand-Archive steamcmd.zip -DestinationPath steamcmd -Force; Remove-Item steamcmd.zip"
)
(
echo "AppBuild"
echo {
echo 	"AppID" "%APPID%"
echo 	"Desc" "Banana Mountain"
echo 	"ContentRoot" "%~dp0"
echo 	"BuildOutput" "%~dp0build_output\"
echo 	"Depots"
echo 	{
echo 		"%DEPOT%"
echo 		{
echo 			"FileMapping"
echo 			{
echo 				"LocalPath" "BananaMountain-win32-x64\*"
echo 				"DepotPath" "."
echo 				"recursive" "1"
echo 			}
echo 		}
echo 	}
echo }
) > app_build_fertig.vdf
echo.
echo Gleich fragt Steam nach deinem Passwort und dem Steam-Guard-Code.
echo.
steamcmd\steamcmd.exe +login %STEAMUSER% +run_app_build "%~dp0app_build_fertig.vdf" +quit
echo.
echo ==============================================
echo Fertig? Dann auf partner.steamgames.com:
echo   SteamPipe - Builds - neuen Build auf "default" setzen.
echo ==============================================
pause
