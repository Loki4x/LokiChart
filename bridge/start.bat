@echo off
REM Menjalankan LokiChart MT5 Bridge (biarkan jendela ini terbuka). Mulai ulang otomatis bila berhenti.
cd /d "%~dp0"
:loop
python lokichart_bridge.py
echo Bridge berhenti, mulai ulang dalam 10 detik...
timeout /t 10 >nul
goto loop
