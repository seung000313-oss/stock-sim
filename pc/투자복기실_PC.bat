@echo off
chcp 65001 >nul
title 투자 복기실 PC 도구
cd /d "%~dp0"
set "PY="
py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY python --version >nul 2>nul && set "PY=python"
if not defined PY (
  echo.
  echo 파이썬이 이 PC에 없어요.
  echo 1. 브라우저에서 python.org 에 들어가 Downloads 에서 Windows용 파이썬을 받아요.
  echo 2. 설치 첫 화면 아래의 "Add python.exe to PATH" 칸을 꼭 체크하고 설치해요.
  echo 3. 설치가 끝나면 이 파일을 다시 두 번 눌러요.
  echo.
  pause
  exit /b
)
echo 투자 복기실 PC 도구를 켜요. 이 창을 닫으면 도구도 꺼져요.
%PY% server.py
echo.
echo 도구가 멈췄어요. 위의 안내를 확인해 주세요.
pause
