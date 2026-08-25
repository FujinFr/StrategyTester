# ÉCHAFAUDAGE — build isolé du seul test SmaCrossover.
# Projet autonome (configurable seul) : ne dépend PAS du CMakeLists racine,
# qui lui essaie de compiler api/backtest/metrics (pas encore écrits).
#
# On ne compile QUE ce qui est nécessaire à SmaCrossover :
#   - src/indicators.cpp        (st::sma)
#   - src/strategies/sma_crossover.cpp
#   - le harnais de test
#
# Build :
#   cmake -S engine/tests -B engine/tests/build
#   cmake --build engine/tests/build
#   ./engine/tests/build/test_sma_crossover

cmake_minimum_required(VERSION 3.20)
project(strategytester_tests CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(ENGINE_SRC ${CMAKE_CURRENT_SOURCE_DIR}/..)

add_executable(test_sma_crossover
  test_sma_crossover.cpp
  ${ENGINE_SRC}/src/indicators.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover.cpp)

target_include_directories(test_sma_crossover PRIVATE ${ENGINE_SRC}/src)

# Harnais pour Backtest::run (makeMetrics vit maintenant dans metrics.cpp)
add_executable(test_run
  test_run.cpp
  ${ENGINE_SRC}/src/backtest.cpp
  ${ENGINE_SRC}/src/metrics.cpp
  ${ENGINE_SRC}/src/indicators.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover.cpp)

target_include_directories(test_run PRIVATE ${ENGINE_SRC}/src)

# Harnais de frontière C-ABI : appelle run_backtest en tableaux plats (comme le fera Java/FFM)
add_executable(test_api
  test_api.cpp
  ${ENGINE_SRC}/src/api.cpp
  ${ENGINE_SRC}/src/backtest.cpp
  ${ENGINE_SRC}/src/metrics.cpp
  ${ENGINE_SRC}/src/indicators.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover.cpp)

target_include_directories(test_api PRIVATE ${ENGINE_SRC}/src ${ENGINE_SRC}/include)

# Suite d'ASSERTIONS : contrairement aux 3 harnais ci-dessus (qui affichent et
# renvoient toujours 0), celui-ci compare a des valeurs attendues et renvoie 1
# en cas d'echec -> c'est lui qui rend `make test-engine` et le CI utiles.
add_executable(test_asserts
  test_asserts.cpp
  ${ENGINE_SRC}/src/api.cpp
  ${ENGINE_SRC}/src/backtest.cpp
  ${ENGINE_SRC}/src/metrics.cpp
  ${ENGINE_SRC}/src/indicators.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover.cpp)

# api.cpp -> il faut aussi include/ pour engine_api.h (les codes ST_*)
target_include_directories(test_asserts PRIVATE ${ENGINE_SRC}/src ${ENGINE_SRC}/include)
