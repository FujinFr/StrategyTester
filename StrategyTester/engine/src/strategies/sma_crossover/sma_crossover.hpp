#pragma once

#include "strategies/strategy.hpp"
#include <iostream>
#include <stdexcept>

namespace st {

    class SmaCrossover : public Strategy {

        public:
            SmaCrossover(int fast, int slow) : fast(fast), slow(slow) {
                if (fast <= 0 || slow <= 0) {
                    std::cerr << "Error because: " << ((slow == 0) ? "slow" : "fast") << " is <= 0";
                    std::cerr << "\nSmaCrossover.hpp -- constructor\n";
                    throw std::invalid_argument("User entered values that will cause a div by 0");
                }
            }
            st::Signal next(const std::vector<Candle>& candles, int i) const override;

        private:
            mutable double fastSum = 0.0; // somme sur la periode donne (avec la val fast)
            mutable double slowSum = 0.0; // somme sur la periode donne (avec la val slow)
            int fast;
            int slow;
    };
}
