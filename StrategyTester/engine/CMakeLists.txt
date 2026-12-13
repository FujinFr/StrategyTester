cmake_minimum_required(VERSION 3.20)
project(strategytester CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# TA-Lib comes from vcpkg (engine/vcpkg.json), static, linked into the shared lib.
find_package(ta-lib CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)

add_library(strategytester SHARED
  src/bridge/api.cpp src/core/backtest.cpp src/core/metrics.cpp
  src/strategies/sma_crossover/sma_crossover.cpp
  # Voie B — interpreteur d'AST
  src/rules/values/const/const_node.cpp
  src/rules/values/field/field_node.cpp
  src/rules/values/arith/arith_node.cpp
  src/rules/conditions/compare/compare_node.cpp
  src/rules/conditions/cross/cross_node.cpp
  src/rules/conditions/between/between_node.cpp
  src/rules/conditions/trend/trend_node.cpp
  src/rules/logic/and_or/and_or_node.cpp
  src/rules/logic/not/not_node.cpp
  src/indicators/talib/talib_series.cpp
  src/indicators/talib/talib_cached_node.cpp
  src/indicators/talib/talib_sourced_node.cpp
  src/indicators/talib/talib_period_node.cpp
  src/indicators/talib/talib_hlc_node.cpp
  src/indicators/macd/macd_node.cpp
  src/indicators/bbands/bbands_node.cpp
  src/indicators/stoch/stoch_node.cpp
  src/indicators/aroon/aroon_node.cpp
  src/indicators/stochrsi/stochrsi_node.cpp
  src/indicators/ad/ad_node.cpp
  src/indicators/adosc/adosc_node.cpp
  src/indicators/avgprice/avgprice_node.cpp
  src/indicators/medprice/medprice_node.cpp
  src/indicators/mfi/mfi_node.cpp
  src/indicators/obv/obv_node.cpp
  src/indicators/sar/sar_node.cpp
  src/indicators/trange/trange_node.cpp
  src/indicators/typprice/typprice_node.cpp
  src/indicators/ultosc/ultosc_node.cpp
  src/indicators/wclprice/wclprice_node.cpp
  src/rules/parser/rule_parser.cpp
  src/rules/rule_strategy.cpp)

target_include_directories(strategytester PUBLIC include src)
target_compile_options(strategytester PRIVATE -O3)
target_link_libraries(strategytester PRIVATE ta-lib::ta-lib nlohmann_json::nlohmann_json)

add_executable(engine_cli src/main.cpp)
target_link_libraries(engine_cli strategytester)
