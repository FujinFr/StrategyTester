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

# Suite d'ASSERTIONS des noeuds d'AST (Voie B). Ne depend que de rules/ :
# ni backtest, ni metrics, ni api.
#
# EXCLUDE_FROM_ALL : tant que bool_nodes.cpp est vide, ce binaire ne peut pas
# s'editer (symboles absents). Sans cette exclusion, `cmake --build` echouerait
# et rendrait `make test-engine` — donc le CI — rouge pour une raison qui n'a
# rien a voir avec les 49 assertions existantes.
# On le construit explicitement :   make test-rules
# Une fois vert, deplacer la cible dans le flot normal (retirer EXCLUDE_FROM_ALL
# et ajouter ./test_rules a la recette test-engine du Makefile).
add_executable(test_rules EXCLUDE_FROM_ALL
  test_rules.cpp
  ${ENGINE_SRC}/src/rules/value_nodes.cpp
  ${ENGINE_SRC}/src/rules/bool_nodes.cpp)

target_include_directories(test_rules PRIVATE ${ENGINE_SRC}/src)
