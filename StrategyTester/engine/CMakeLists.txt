cmake_minimum_required(VERSION 3.20)
project(strategytester CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(strategytester SHARED
  src/api.cpp src/backtest.cpp src/metrics.cpp src/indicators.cpp
  src/strategies/sma_crossover.cpp
  # Voie B — interpreteur d'AST (fichiers encore vides, compilent deja)
  src/rules/value_nodes.cpp src/rules/bool_nodes.cpp src/rules/rule_strategy.cpp)

target_include_directories(strategytester PUBLIC include src)
target_compile_options(strategytester PRIVATE -O3)

add_executable(engine_cli src/main.cpp)
target_link_libraries(engine_cli strategytester)
