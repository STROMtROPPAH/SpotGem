@echo off
TITLE SpotGem - FOP Requirements & Exception Verifier Demo
COLOR 0B

echo ======================================================================
echo    Running ExceptionAndArrayDemo for Video Presentation
echo ======================================================================
echo.

set JAVA_CMD=java
set JAVAC_CMD=javac
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\javac.exe" set "JAVAC_CMD=%JAVA_HOME%\bin\javac.exe"
if exist "C:\Program Files\Java\jdk-27\bin\javac.exe" set "JAVAC_CMD=C:\Program Files\Java\jdk-27\bin\javac.exe"
if not exist "%JAVAC_CMD%" if exist "C:\Program Files\Java\jdk-25.0.4\bin\javac.exe" set "JAVAC_CMD=C:\Program Files\Java\jdk-25.0.4\bin\javac.exe"
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\java.exe" set "JAVA_CMD=%JAVA_HOME%\bin\java.exe"
if exist "C:\Program Files\Java\jdk-27\bin\java.exe" set "JAVA_CMD=C:\Program Files\Java\jdk-27\bin\java.exe"
if not exist "%JAVA_CMD%" if exist "C:\Program Files\Java\jdk-25.0.4\bin\java.exe" set "JAVA_CMD=C:\Program Files\Java\jdk-25.0.4\bin\java.exe"

IF NOT EXIST "bin" mkdir bin

echo [1/2] Compiling verification classes...
"%JAVAC_CMD%" -encoding UTF-8 -d bin src\Main.java src\exceptions\*.java src\models\*.java src\services\*.java src\server\*.java src\test\*.java
IF %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Compilation failed. Check that a JDK is installed.
    pause
    exit /b %ERRORLEVEL%
)

echo [2/2] Running ExceptionAndArrayDemo...
"%JAVA_CMD%" -Dfile.encoding=UTF-8 -cp bin test.ExceptionAndArrayDemo

echo.
pause
