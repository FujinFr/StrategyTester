#   make run-engine     => compile + lance le CLI du moteur C++ seul
#   make test-engine    => compile + lance les 3 harnais de test C++
#   make run-backend    => API Java :8080 (Gradle recompile la dylib avant)
#   make run-frontend   => front Vite :5173

ENGINE_BUILD := engine/build
TESTS_BUILD  := engine/tests/build

build-engine:
	cmake -S engine -B $(ENGINE_BUILD) -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
	cmake --build $(ENGINE_BUILD)

run-engine: build-engine
	./$(ENGINE_BUILD)/engine_cli

test-engine:
	cmake -S engine/tests -B $(TESTS_BUILD)
	cmake --build $(TESTS_BUILD)
	./$(TESTS_BUILD)/test_asserts
	./$(TESTS_BUILD)/test_sma_crossover
	./$(TESTS_BUILD)/test_run
	./$(TESTS_BUILD)/test_api

# La dylib est recompilée par Gradle (tâche buildEngine) avant bootRun.
run-backend:
	cd backend && ./gradlew bootRun

run-frontend:
	cd frontend && npm run dev

clean:
	rm -rf $(ENGINE_BUILD) $(TESTS_BUILD)
	cd backend && ./gradlew -q clean

.PHONY: build-engine run-engine test-engine run-backend run-frontend clean
