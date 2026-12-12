#   make run-engine     => compile + lance le CLI du moteur C++ seul
#   make test-engine    => compile + lance les 3 harnais de test C++
#   make test-rules     => assertions des noeuds d'AST (Voie B), cible isolee
#   make run-backend    => API Node :8080 (recompile la lib C++ avant)
#   make test-backend   => tests du backend (pont koffi + HTTP)
#   make run-frontend   => front Vite :5173

ENGINE_BUILD := engine/build
TESTS_BUILD  := engine/tests/build
# .dylib sur macOS, .so sur Linux
LIB_EXT      := $(if $(filter Darwin,$(shell uname -s)),dylib,so)
ENGINE_LIB   := $(abspath $(ENGINE_BUILD))/libstrategytester.$(LIB_EXT)
RULE_SCHEMA  := $(abspath schema/strategy-rule.schema.json)

# vcpkg brings TA-Lib (manifest: engine/vcpkg.json). Override VCPKG_ROOT if vcpkg lives elsewhere.
# Both CMake projects (engine and engine/tests) share one manifest and one install dir.
VCPKG_ROOT   ?= $(HOME)/vcpkg
VCPKG_FLAGS  := -DCMAKE_TOOLCHAIN_FILE=$(VCPKG_ROOT)/scripts/buildsystems/vcpkg.cmake \
                -DVCPKG_MANIFEST_DIR=$(abspath engine) \
                -DVCPKG_INSTALLED_DIR=$(abspath engine)/vcpkg_installed

build-engine:
	cmake -S engine -B $(ENGINE_BUILD) $(VCPKG_FLAGS) -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
	cmake --build $(ENGINE_BUILD)

run-engine: build-engine
	./$(ENGINE_BUILD)/engine_cli

test-engine:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD)
	./$(TESTS_BUILD)/test_asserts
	./$(TESTS_BUILD)/test_sma_crossover
	./$(TESTS_BUILD)/test_run
	./$(TESTS_BUILD)/test_api

# Cible isolée (EXCLUDE_FROM_ALL côté CMake) : tant que bool_nodes.cpp est vide,
# l'édition de liens échoue. Volontairement hors de test-engine pour ne pas
# rendre le CI rouge pendant l'écriture de la Voie B.
test-rules:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD) --target test_rules
	./$(TESTS_BUILD)/test_rules

# Garde-fous Voie B (session 2) : rouges tant que les gardes ne sont pas codées.
test-guards:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD) --target test_guards
	./$(TESTS_BUILD)/test_guards

# Voie B step 3: Voie A oracle vs the same rule as an AST, same numbers.
test-equivalence:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD) --target test_equivalence
	./$(TESTS_BUILD)/test_equivalence

# Voie B step 4: indicator nodes vs hand-computed values.
test-indicators:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD) --target test_indicators
	./$(TESTS_BUILD)/test_indicators

# Voie B catalogue wave 3: the 11 OHLCV leaves vs hand-computed values and naive oracles.
test-catalogue:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD) --target test_catalogue
	./$(TESTS_BUILD)/test_catalogue

test-parser:
	cmake -S engine/tests -B $(TESTS_BUILD) $(VCPKG_FLAGS)
	cmake --build $(TESTS_BUILD) --target test_parser
	./$(TESTS_BUILD)/test_parser

run-backend: build-engine
	cd backend && ENGINE_LIB_PATH=$(ENGINE_LIB) RULE_SCHEMA_PATH=$(RULE_SCHEMA) npm run dev

test-backend: build-engine
	cd backend && ENGINE_LIB_PATH=$(ENGINE_LIB) npm test

run-frontend:
	cd frontend && npm run dev

clean:
	rm -rf $(ENGINE_BUILD) $(TESTS_BUILD)
	rm -rf backend/dist

.PHONY: build-engine run-engine test-engine test-rules test-guards test-equivalence test-indicators test-catalogue test-parser run-backend test-backend run-frontend clean
