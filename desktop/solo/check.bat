@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
echo PingPong PP-165
echo 로컬 모델과 엔진을 검사합니다. 마이크와 통화는 사용하지 않습니다.
"engine\python.exe" -EsB "engine\entry.py" --check "models"
if errorlevel 1 (
  echo 검사 실패. 압축을 모두 풀었는지, Microsoft Visual C++ v14 x64 런타임이 있는지 확인하세요.
  pause
  exit /b 1
)
echo 엔진 검사 통과. 실제 통화와 헤드셋 출력은 별도로 확인하세요.
pause
exit /b 0
