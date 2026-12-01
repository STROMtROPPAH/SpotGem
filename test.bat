@echo off
TITLE SpotGem - FOP Requirements & Exception Verifier Demo
COLOR 0B

echo ======================================================================
echo    Running ExceptionAndArrayDemo for Video Presentation
echo ======================================================================
echo.

REM Detect java command
set JAVA_CMD=java
where java >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    if exist "C:\Program Files\Java\jdk-25.0.4\bin\java.exe" (
        set "JAVA_CMD=C:\Program Files\Java\jdk-25.0.4\bin\java.exe"
    )
)

"%JAVA_CMD%" -cp bin test.ExceptionAndArrayDemo

echo.
pause
