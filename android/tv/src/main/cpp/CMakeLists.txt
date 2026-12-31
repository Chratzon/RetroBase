cmake_minimum_required(VERSION 3.22)
project(moredocktv C)

# mGBA (MPL-2.0) wird unverändert aus dem offiziellen Archiv geholt und statisch eingebunden, nur mit dem GB/GBC-Kern.
include(FetchContent)
set(LIBMGBA_ONLY ON)
set(M_CORE_GB ON CACHE BOOL "" FORCE)
set(M_CORE_GBA OFF CACHE BOOL "" FORCE)
set(CMAKE_POLICY_VERSION_MINIMUM 3.5)
FetchContent_Declare(mgba
    URL https://github.com/mgba-emu/mgba/archive/refs/tags/0.10.5.tar.gz
    URL_HASH SHA256=91d6fbd32abcbdf030d58d3f562de25ebbc9d56040d513ff8e5c19bee9dacf14)
FetchContent_MakeAvailable(mgba)

add_library(engine STATIC engine.c)
target_include_directories(engine PUBLIC ${mgba_SOURCE_DIR}/include ${mgba_SOURCE_DIR}/src ${mgba_BINARY_DIR}/include)
get_directory_property(MGBA_DEFS DIRECTORY ${mgba_SOURCE_DIR} COMPILE_DEFINITIONS)
target_compile_definitions(engine PUBLIC ${MGBA_DEFS} M_CORE_GB)
target_link_libraries(engine PUBLIC mgba)
set_property(TARGET engine PROPERTY POSITION_INDEPENDENT_CODE ON)

if(ANDROID)
    add_library(moredocktv SHARED jni.c)
    target_link_libraries(moredocktv engine EGL log)
else()
    add_executable(engine_test test/engine_test.c)
    target_link_libraries(engine_test engine pthread m)
endif()
