@echo off
setlocal
for %%I in ("%~dp0..\..") do set "VF_REPOSITORY=%%~fI"
set "VF_EDK=%VF_REPOSITORY%\.native-build\edk2-pv"
set "VF_PROBE=%VF_REPOSITORY%\.native-build\firmware-probe"
set "VF_DEFINES="
if /I "%~1"=="runtime-reset" (
  set "VF_PROBE=%VF_REPOSITORY%\.native-build\runtime-reset-probe"
  set "VF_DEFINES=/DVF_RUNTIME_RESET_TEST"
)
if not exist "%VF_PROBE%" mkdir "%VF_PROBE%"
call "C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 exit /b 1
cl /nologo /c /W4 /WX /O2 /Oi /GS- /Zl %VF_DEFINES% /I"%VF_EDK%\MdePkg\Include" /I"%VF_EDK%\MdePkg\Include\X64" /Fo"%VF_PROBE%\probe.obj" "%VF_REPOSITORY%\native\tests\firmware-probe.c"
if errorlevel 1 exit /b 1
link /nologo /nodefaultlib /subsystem:efi_application /entry:EfiMain /machine:x64 /out:"%VF_PROBE%\unsigned.efi" "%VF_PROBE%\probe.obj"
exit /b %ERRORLEVEL%
