#pragma once

#include <vector>
# include "core/common_types/types.hpp"

namespace st {

    class Strategy {
        public:
            virtual ~Strategy() = default;
            virtual Signal next(const std::vector<Candle>& close, int i) const = 0;
    };
}
