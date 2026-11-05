cmake_minimum_required(VERSION 3.20)
project(strategytester CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(strategytester SHARED
  src/bridge/api.cpp src/core/backtest.cpp src/core/metrics.cpp src/indicators/sma/sma.cpp
  src/strategies/sma_crossover.cpp
  # Voie B — interpreteur d'AST
  src/rules/values/value_nodes.cpp
  src/rules/conditions/condition_nodes.cpp
  src/rules/logic/logic_nodes.cpp
  src/rules/indicators/sma/sma_node.cpp
  src/rules/rule_strategy.cpp)

target_include_directories(strategytester PUBLIC include src)
target_compile_options(strategytester PRIVATE -O3)

add_executable(engine_cli src/main.cpp)
target_link_libraries(engine_cli strategytester)
