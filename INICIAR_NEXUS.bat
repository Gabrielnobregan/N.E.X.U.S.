@echo off
chcp 65001 >nul
color 0B
title N.E.X.U.S. — Instalador

echo.
echo  ╔══════════════════════════════════════════════════╗
echo  ║   N.E.X.U.S. — Networked Executive Universal    ║
echo  ║                System  v1.0                      ║
echo  ╚══════════════════════════════════════════════════╝
echo.

:: ── Verifica Node.js ─────────────────────────────────────────────────────────
node --version >nul 2>&1
if errorlevel 1 (
    echo  [ERRO] Node.js nao encontrado!
    echo  Instale em: https://nodejs.org  ^(versao LTS^)
    echo.
    pause & exit /b 1
)
for /f "tokens=*" %%i in ('node --version') do set NODE_VER=%%i
echo  [OK] Node.js %NODE_VER% detectado.

:: ── Instala dependências ──────────────────────────────────────────────────────
echo.
echo  [*] Instalando dependencias...
cd /d "%~dp0"
call npm install --silent
if errorlevel 1 (
    echo  [ERRO] Falha ao instalar dependencias.
    pause & exit /b 1
)
echo  [OK] Dependencias instaladas.

:: ── Chave da API ─────────────────────────────────────────────────────────────
echo.
if "%ANTHROPIC_API_KEY%"=="" (
    echo  [!] Chave da API Anthropic nao encontrada.
    set /p API_KEY="  Cole sua chave (sk-ant-...): "
    if not "!API_KEY!"=="" (
        setx ANTHROPIC_API_KEY "!API_KEY!" >nul
        set ANTHROPIC_API_KEY=!API_KEY!
        echo  [OK] Chave salva permanentemente.
    )
) else (
    echo  [OK] Chave da API ja configurada.
)

:: ── Inicia N.E.X.U.S. ────────────────────────────────────────────────────────
echo.
echo  ╔══════════════════════════════════════════════════╗
echo  ║          INICIANDO N.E.X.U.S. ...               ║
echo  ╚══════════════════════════════════════════════════╝
echo.
node nexus.js
pause
