@echo off
REM Memasang paket Python yang dibutuhkan LokiChart MT5 Bridge
cd /d "%~dp0"
python -m pip install --upgrade pip
python -m pip install MetaTrader5
REM buka port 8765 di Windows Firewall
netsh advfirewall firewall add rule name="LokiChart MT5 Bridge" dir=in action=allow protocol=TCP localport=8765
echo.
echo Selesai. Jalankan start.bat
pause
