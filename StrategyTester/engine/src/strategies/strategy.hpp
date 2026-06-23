#pragma once

#include <vector>
# include "../types.hpp"

namespace st {

    class Strategy {
        public:
            virtual ~Strategy() = default;
            virtual Signal next(const std::vector<double>& close, int i) const = 0;
    };
}
