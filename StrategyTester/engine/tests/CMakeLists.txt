cmake_minimum_required(VERSION 3.20)
project(strategytester_tests CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(ENGINE_SRC ${CMAKE_CURRENT_SOURCE_DIR}/..)

# TA-Lib from vcpkg, same manifest as the engine (engine/vcpkg.json).
find_package(ta-lib CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)

# Everything api.cpp needs since contract v2 (run_backtest_rule: parser + AST + TA-Lib).
set(VOIE_B_SRC
  ${ENGINE_SRC}/src/rules/values/const/const_node.cpp
  ${ENGINE_SRC}/src/rules/values/field/field_node.cpp
  ${ENGINE_SRC}/src/rules/values/arith/arith_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/compare/compare_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/cross/cross_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/between/between_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/trend/trend_node.cpp
  ${ENGINE_SRC}/src/rules/logic/and_or/and_or_node.cpp
  ${ENGINE_SRC}/src/rules/logic/not/not_node.cpp
  ${ENGINE_SRC}/src/rules/rule_strategy.cpp
  ${ENGINE_SRC}/src/rules/parser/rule_parser.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_series.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_cached_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_sourced_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_period_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_hlc_node.cpp
  ${ENGINE_SRC}/src/indicators/macd/macd_node.cpp
  ${ENGINE_SRC}/src/indicators/bbands/bbands_node.cpp
  ${ENGINE_SRC}/src/indicators/stoch/stoch_node.cpp
  ${ENGINE_SRC}/src/indicators/aroon/aroon_node.cpp
  ${ENGINE_SRC}/src/indicators/stochrsi/stochrsi_node.cpp
  ${ENGINE_SRC}/src/indicators/ad/ad_node.cpp
  ${ENGINE_SRC}/src/indicators/adosc/adosc_node.cpp
  ${ENGINE_SRC}/src/indicators/avgprice/avgprice_node.cpp
  ${ENGINE_SRC}/src/indicators/medprice/medprice_node.cpp
  ${ENGINE_SRC}/src/indicators/mfi/mfi_node.cpp
  ${ENGINE_SRC}/src/indicators/obv/obv_node.cpp
  ${ENGINE_SRC}/src/indicators/sar/sar_node.cpp
  ${ENGINE_SRC}/src/indicators/trange/trange_node.cpp
  ${ENGINE_SRC}/src/indicators/typprice/typprice_node.cpp
  ${ENGINE_SRC}/src/indicators/ultosc/ultosc_node.cpp
  ${ENGINE_SRC}/src/indicators/wclprice/wclprice_node.cpp)

# tests for the engine itself (not the API)
add_executable(test_sma_crossover
  test_sma_crossover.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover/sma_crossover.cpp)
target_include_directories(test_sma_crossover PRIVATE ${ENGINE_SRC}/src)

# tests for the engine API)
add_executable(test_run
  test_run.cpp
  ${ENGINE_SRC}/src/core/backtest.cpp
  ${ENGINE_SRC}/src/core/metrics.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover/sma_crossover.cpp)
target_include_directories(test_run PRIVATE ${ENGINE_SRC}/src)

# tests for the engine API
add_executable(test_api
  test_api.cpp
  ${ENGINE_SRC}/src/bridge/api.cpp
  ${ENGINE_SRC}/src/core/backtest.cpp
  ${ENGINE_SRC}/src/core/metrics.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover/sma_crossover.cpp
  ${VOIE_B_SRC})
target_include_directories(test_api PRIVATE ${ENGINE_SRC}/src ${ENGINE_SRC}/include)
target_link_libraries(test_api PRIVATE ta-lib::ta-lib nlohmann_json::nlohmann_json)

add_executable(test_asserts
  test_asserts.cpp
  ${ENGINE_SRC}/src/bridge/api.cpp
  ${ENGINE_SRC}/src/core/backtest.cpp
  ${ENGINE_SRC}/src/core/metrics.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover/sma_crossover.cpp
  ${VOIE_B_SRC})

target_include_directories(test_asserts PRIVATE ${ENGINE_SRC}/src ${ENGINE_SRC}/include)
target_link_libraries(test_asserts PRIVATE ta-lib::ta-lib nlohmann_json::nlohmann_json)

add_executable(test_rules EXCLUDE_FROM_ALL
  test_rules.cpp
  ${ENGINE_SRC}/src/rules/values/const/const_node.cpp
  ${ENGINE_SRC}/src/rules/values/field/field_node.cpp
  ${ENGINE_SRC}/src/rules/values/arith/arith_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/compare/compare_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/cross/cross_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/between/between_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/trend/trend_node.cpp
  ${ENGINE_SRC}/src/rules/logic/and_or/and_or_node.cpp
  ${ENGINE_SRC}/src/rules/logic/not/not_node.cpp
  ${ENGINE_SRC}/src/rules/rule_strategy.cpp)

target_include_directories(test_rules PRIVATE ${ENGINE_SRC}/src)

# Garde-fous de la Voie B (session 2) : écrits AVANT le code, rouges tant que
# les gardes manquent. Hors de test_rules, car l'absence de garde segfaulte.
add_executable(test_guards EXCLUDE_FROM_ALL
  test_guards.cpp
  ${ENGINE_SRC}/src/rules/values/const/const_node.cpp
  ${ENGINE_SRC}/src/rules/values/field/field_node.cpp
  ${ENGINE_SRC}/src/rules/values/arith/arith_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/compare/compare_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/cross/cross_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/between/between_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/trend/trend_node.cpp
  ${ENGINE_SRC}/src/rules/logic/and_or/and_or_node.cpp
  ${ENGINE_SRC}/src/rules/logic/not/not_node.cpp
  ${ENGINE_SRC}/src/rules/rule_strategy.cpp)

target_include_directories(test_guards PRIVATE ${ENGINE_SRC}/src)

# Voie B step 3: SmaCrossover (Voie A oracle) vs the same rule as an AST.
add_executable(test_equivalence EXCLUDE_FROM_ALL
  test_equivalence.cpp
  ${ENGINE_SRC}/src/core/backtest.cpp
  ${ENGINE_SRC}/src/core/metrics.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover/sma_crossover.cpp
  ${ENGINE_SRC}/src/rules/values/field/field_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_series.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_cached_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_sourced_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_period_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_hlc_node.cpp
  ${ENGINE_SRC}/src/rules/conditions/compare/compare_node.cpp
  ${ENGINE_SRC}/src/rules/rule_strategy.cpp)

target_include_directories(test_equivalence PRIVATE ${ENGINE_SRC}/src)
target_link_libraries(test_equivalence PRIVATE ta-lib::ta-lib)

# Voie B step 4: indicator nodes (EMA, then RSI, ATR) against hand-computed values.
add_executable(test_indicators EXCLUDE_FROM_ALL
  test_indicators.cpp
  ${ENGINE_SRC}/src/rules/values/field/field_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_series.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_cached_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_sourced_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_period_node.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_hlc_node.cpp
  ${ENGINE_SRC}/src/indicators/macd/macd_node.cpp
  ${ENGINE_SRC}/src/indicators/bbands/bbands_node.cpp
  ${ENGINE_SRC}/src/indicators/stoch/stoch_node.cpp
  ${ENGINE_SRC}/src/indicators/aroon/aroon_node.cpp
  ${ENGINE_SRC}/src/indicators/stochrsi/stochrsi_node.cpp
  ${ENGINE_SRC}/src/indicators/ad/ad_node.cpp
  ${ENGINE_SRC}/src/indicators/adosc/adosc_node.cpp
  ${ENGINE_SRC}/src/indicators/avgprice/avgprice_node.cpp
  ${ENGINE_SRC}/src/indicators/medprice/medprice_node.cpp
  ${ENGINE_SRC}/src/indicators/mfi/mfi_node.cpp
  ${ENGINE_SRC}/src/indicators/obv/obv_node.cpp
  ${ENGINE_SRC}/src/indicators/sar/sar_node.cpp
  ${ENGINE_SRC}/src/indicators/trange/trange_node.cpp
  ${ENGINE_SRC}/src/indicators/typprice/typprice_node.cpp
  ${ENGINE_SRC}/src/indicators/ultosc/ultosc_node.cpp
  ${ENGINE_SRC}/src/indicators/wclprice/wclprice_node.cpp)

target_include_directories(test_indicators PRIVATE ${ENGINE_SRC}/src)
target_link_libraries(test_indicators PRIVATE ta-lib::ta-lib)

# Voie B step 5: JSON rule -> AST (parser), checked against the schema examples
# and against the Voie A oracle.
add_executable(test_parser EXCLUDE_FROM_ALL
  test_parser.cpp
  ${ENGINE_SRC}/src/bridge/api.cpp
  ${ENGINE_SRC}/src/core/backtest.cpp
  ${ENGINE_SRC}/src/core/metrics.cpp
  ${ENGINE_SRC}/src/strategies/sma_crossover/sma_crossover.cpp
  ${VOIE_B_SRC})

target_include_directories(test_parser PRIVATE ${ENGINE_SRC}/src ${ENGINE_SRC}/include)
target_compile_definitions(test_parser PRIVATE
  SCHEMA_EXAMPLES_DIR="${ENGINE_SRC}/../schema/examples"
  PERIOD_MINIMUMS_FILE="${ENGINE_SRC}/../schema/period-minimums.json")
target_link_libraries(test_parser PRIVATE ta-lib::ta-lib nlohmann_json::nlohmann_json)

# Voie B catalogue wave 3: the 11 OHLCV leaves (trange, price transforms, sar, ultosc, obv, ad, adosc, mfi)
# against hand-computed values, naive oracles and TA-Lib's lookbacks.
add_executable(test_catalogue EXCLUDE_FROM_ALL
  test_catalogue.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_series.cpp
  ${ENGINE_SRC}/src/indicators/talib/talib_cached_node.cpp
  ${ENGINE_SRC}/src/indicators/ad/ad_node.cpp
  ${ENGINE_SRC}/src/indicators/adosc/adosc_node.cpp
  ${ENGINE_SRC}/src/indicators/avgprice/avgprice_node.cpp
  ${ENGINE_SRC}/src/indicators/medprice/medprice_node.cpp
  ${ENGINE_SRC}/src/indicators/mfi/mfi_node.cpp
  ${ENGINE_SRC}/src/indicators/obv/obv_node.cpp
  ${ENGINE_SRC}/src/indicators/sar/sar_node.cpp
  ${ENGINE_SRC}/src/indicators/trange/trange_node.cpp
  ${ENGINE_SRC}/src/indicators/typprice/typprice_node.cpp
  ${ENGINE_SRC}/src/indicators/ultosc/ultosc_node.cpp
  ${ENGINE_SRC}/src/indicators/wclprice/wclprice_node.cpp)

target_include_directories(test_catalogue PRIVATE ${ENGINE_SRC}/src)
target_link_libraries(test_catalogue PRIVATE ta-lib::ta-lib)
