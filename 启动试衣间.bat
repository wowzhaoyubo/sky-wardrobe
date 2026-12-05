@echo off
setlocal enableextensions
chcp 65001 >nul
title SKY 试衣间 - 本地服务
cd /d "%~dp0"

set "PORT=8399"
netstat -ano | findstr /c:":8399 " >nul 2>&1
if not errorlevel 1 set "PORT=8400"

set "PY="
python --version >nul 2>&1
if not errorlevel 1 set "PY=python"
if defined PY goto :launch
py -3 --version >nul 2>&1
if not errorlevel 1 set "PY=py -3"
if defined PY goto :launch
python3 --version >nul 2>&1
if not errorlevel 1 set "PY=python3"
if not defined PY goto :trynode

:launch
echo ==============================================
echo    SKY 试衣间 - 本地启动
echo    http://127.0.0.1:%PORT%/index.html
echo ==============================================
echo.
echo 引擎: %PY%
echo 正在启动本地服务，浏览器会在 2 秒后自动打开...
echo 关闭本窗口即停止服务。
echo.
start "" /min cmd /c "timeout /t 2 >nul & start http://127.0.0.1:%PORT%/index.html"
%PY% -m http.server %PORT% --bind 127.0.0.1
goto :done

:trynode
where node >nul 2>&1
if errorlevel 1 goto :nofound
echo ==============================================
echo    SKY 试衣间 - 本地启动 (Node.js)
echo    http://127.0.0.1:%PORT%/index.html
echo ==============================================
echo.
start "" /min cmd /c "timeout /t 3 >nul & start http://127.0.0.1:%PORT%/index.html"
npx --yes http-server -p %PORT% -a 127.0.0.1 -c-1
goto :done

:nofound
echo.
echo [错误] 没有找到 Python 或 Node.js。
echo.
echo 解决办法二选一：
echo   1) 安装 Python 3: https://www.python.org/downloads/
echo      安装时务必勾选 Add python.exe to PATH
echo   2) 安装 Node.js: https://nodejs.org/
echo.
echo 装好后重新双击本文件即可。
echo.
pause
goto :eof

:done
echo.
echo 服务已停止。
pause
