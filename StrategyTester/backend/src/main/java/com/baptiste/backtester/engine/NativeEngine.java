/*
   FunctionDescriptor.of(retour, param1, …, param12) => décrit la signature C

   extern "C" int run_backtest(const double* candles, int n, int strategy_id,
   const double* params, int n_params,
   double* out_equity, double* out_trades, int max_trades,
   int* out_n_trades, double* out_metrics
   , double initialCapital, double fee);
   */

package com.baptiste.backtester.engine;

import java.lang.foreign.Arena;
import java.lang.foreign.FunctionDescriptor;
import java.lang.foreign.Linker;
import java.lang.foreign.SymbolLookup;
import java.lang.foreign.ValueLayout;
import java.lang.invoke.MethodHandle;

class NativeEngine {

    // def de la fonction qui fait le lien entre JAVA et c++
    private static final FunctionDescriptor descRunBacktest = FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT,
            ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT,
            ValueLayout.ADDRESS, ValueLayout.ADDRESS,
            ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.ADDRESS,
            ValueLayout.JAVA_DOUBLE, ValueLayout.JAVA_DOUBLE);

    // trougve le fichier et la fct (ici run_backtest)
    private static final Linker linker = Linker.nativeLinker();
    // duree de vie de la lib (ici egale a la duree de vie de la JVM)
    private static final Arena arena = Arena.global();
    private static final SymbolLookup engineApi = SymbolLookup.libraryLookup(
            System.getProperty("engine.lib-path", "../engine/build/libstrategytester.dylib"),
            arena
            );
    public static final MethodHandle runBacktest = linker.downcallHandle(
            engineApi.findOrThrow("run_backtest"),
            descRunBacktest
            );
}
