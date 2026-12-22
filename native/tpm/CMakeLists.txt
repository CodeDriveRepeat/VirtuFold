cmake_minimum_required(VERSION 3.24)
cmake_policy(SET CMP0091 NEW)
project(VirtuFoldTpm C)
if(NOT WIN32 OR NOT MSVC)
  message(FATAL_ERROR "Build this integration with the Windows MSVC toolchain")
endif()
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
set(TPM_SOURCE "" CACHE PATH "Pinned Microsoft ms-tpm-20-ref source directory")
set(OPENSSL_ROOT_DIR "" CACHE PATH "Static x64 OpenSSL installation")
set(OPENSSL_USE_STATIC_LIBS TRUE)
find_package(OpenSSL REQUIRED)
link_directories("${OPENSSL_ROOT_DIR}/lib")
set(Tpm_BuildOption_LibOnly TRUE)
add_subdirectory("${TPM_SOURCE}/TPMCmd" reference)
add_subdirectory("${TPM_SOURCE}/TPMCmd/Platform" platform)
add_library(virtufold-tpm SHARED virtufold_tpm.c
  "${TPM_SOURCE}/TPMCmd/Simulator/src/TPMCmdp.c")
target_include_directories(virtufold-tpm PRIVATE
  "${TPM_SOURCE}/TPMCmd/Simulator/src"
  "${TPM_SOURCE}/TPMCmd/Simulator/include"
  "${TPM_SOURCE}/TPMCmd/Simulator/include/prototypes")
target_link_libraries(virtufold-tpm PRIVATE Tpm_CoreLib Tpm_PlatformLib
  Tpm_CryptoLib_TpmBigNum OpenSSL::Crypto ws2_32 crypt32 bcrypt rpcrt4)
target_compile_definitions(virtufold-tpm PRIVATE WIN32_LEAN_AND_MEAN)
add_executable(virtufold-tpm-tool tpm_tool.c)
target_link_libraries(virtufold-tpm-tool PRIVATE virtufold-tpm)
install(TARGETS virtufold-tpm virtufold-tpm-tool RUNTIME DESTINATION bin)
