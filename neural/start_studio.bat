@echo off
chcp 65001 >nul
rem Запуск моста между генератором и ACE-Step. Перед этим запустите start_api_server.bat в папке ACE-Step.
cd /d "%~dp0.."
where py >nul 2>nul && (py -3 neural\bridge.py %* & goto :eof)
where python >nul 2>nul && (python neural\bridge.py %* & goto :eof)
echo Не найден Python 3. Установите его с https://www.python.org/downloads/ (галочка "Add Python to PATH").
pause
