@echo off
setlocal
for %%I in ("%~dp0..\..") do set "VF_REPOSITORY=%%~fI"
set "VF_EDK=%VF_REPOSITORY%\.native-build\edk2-pv"
set "PYTHON_COMMAND=python"
set "NASM_PREFIX=%VF_REPOSITORY%\.native-build\vcpkg\downloads\tools\nasm\nasm-3.01\"
set "IASL_PREFIX=%VF_REPOSITORY%\.native-build\acpica\generate\unix\bin\"
for /f %%R in ('git -C "%VF_EDK%" rev-parse HEAD') do set "VF_EDK_REV=%%R"
if not "%VF_EDK_REV%"=="556dcfb466e9f05affeaff881d738807f8156d3c" exit /b 1
node "%VF_REPOSITORY%\native\build\prepare-firmware.mjs"
if errorlevel 1 exit /b 1
cd /d "%VF_EDK%"
call edksetup.bat Rebuild VS2022 > "%VF_REPOSITORY%\.native-build\firmware-tools-build.log" 2>&1
if errorlevel 1 exit /b 1
if /I "%1"=="plain" goto Plain
call build -a X64 -b RELEASE -t VS2022 -p OvmfPkg/OvmfPkgX64.dsc -D QEMU_PV_VARS=TRUE -D SECURE_BOOT_ENABLE=TRUE -D SMM_REQUIRE=FALSE -D TPM2_ENABLE=TRUE -D FD_SIZE_4MB -D BUILD_SHELL=FALSE -n 8 > "%VF_REPOSITORY%\.native-build\firmware-build.log" 2>&1
exit /b %ERRORLEVEL%
:Plain
call build -a X64 -b RELEASE -t VS2022 -p OvmfPkg/VirtuFoldPlain.dsc -D QEMU_PV_VARS=FALSE -D SECURE_BOOT_ENABLE=FALSE -D SMM_REQUIRE=FALSE -D TPM2_ENABLE=TRUE -D FD_SIZE_4MB -D BUILD_SHELL=FALSE -n 8 > "%VF_REPOSITORY%\.native-build\firmware-plain-build.log" 2>&1
exit /b %ERRORLEVEL%
