@echo off
TITLE SpotGem - Interactive Hidden Gem & Anti-Hype Atlas (UM FOP Track 7)
COLOR 0A

echo ======================================================================
echo    UNIVERSITI MALAYA - FACULTY OF COMPUTER SCIENCE ^& IT
echo          FUNDAMENTALS OF PROGRAMMING (FOP) PROJECT
echo          Track 7: Community ^& Social Impact
echo  SpotGem: Global Interactive Hidden Gem Discovery ^& Anti-Hype Atlas
echo ======================================================================
echo.

IF NOT EXIST "bin" (
    mkdir bin
)

REM Detect javac command
set JAVAC_CMD=javac
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\javac.exe" set "JAVAC_CMD=%JAVA_HOME%\bin\javac.exe"
if exist "C:\Program Files\Java\jdk-27\bin\javac.exe" set "JAVAC_CMD=C:\Program Files\Java\jdk-27\bin\javac.exe"
if not exist "%JAVAC_CMD%" if exist "C:\Program Files\Java\jdk-25.0.4\bin\javac.exe" set "JAVAC_CMD=C:\Program Files\Java\jdk-25.0.4\bin\javac.exe"

REM Detect java command
set JAVA_CMD=java
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\java.exe" set "JAVA_CMD=%JAVA_HOME%\bin\java.exe"
if exist "C:\Program Files\Java\jdk-27\bin\java.exe" set "JAVA_CMD=C:\Program Files\Java\jdk-27\bin\java.exe"
if not exist "%JAVA_CMD%" if exist "C:\Program Files\Java\jdk-25.0.4\bin\java.exe" set "JAVA_CMD=C:\Program Files\Java\jdk-25.0.4\bin\java.exe"

echo [1/3] Compiling Java backend classes...
"%JAVAC_CMD%" -encoding UTF-8 -d bin src\Main.java src\exceptions\*.java src\models\*.java src\services\*.java src\server\*.java src\test\*.java

IF %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Compilation failed! Please check JDK installation.
    pause
    exit /b %ERRORLEVEL%
)

echo [2/3] Compilation successful!
echo.
echo [3/3] Launching SpotGem Java Backend ^& Web Map GUI...
echo.
"%JAVA_CMD%" -Dfile.encoding=UTF-8 -cp bin Main

pause
