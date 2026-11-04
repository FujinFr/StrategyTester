#pragma once

#include "rules/node.hpp"
#include "strategies/strategy.hpp"

#include <algorithm>
#include <cstddef>
#include <memory>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace st
{

    class RuleStrategy : public Strategy
    {
    private:
        std::unique_ptr<BoolNode> shortRule_;
        std::unique_ptr<BoolNode> longRule_;
        int lookback_;
        // The caches filled by prepare() belong to these candles only.
        const Candle *preparedData_;
        std::size_t preparedSize_;

    public:
        RuleStrategy(std::unique_ptr<BoolNode> longRule,
                     std::unique_ptr<BoolNode> shortRule,
                     const std::vector<Candle> &candles)
            : shortRule_(std::move(shortRule))
            , longRule_(std::move(longRule))
            , lookback_(0)
            , preparedData_(candles.data())
            , preparedSize_(candles.size())
        {
            if (!longRule_)
            {
                throw std::invalid_argument("RuleStrategy: longRule must not be null");
            }

            if (!shortRule_)
            {
                this->lookback_ = this->longRule_->prepare(candles);
            }
            else
            {
                this->lookback_ = std::max(this->longRule_->prepare(candles),
                                      this->shortRule_->prepare(candles));
            }

            if (std::cmp_greater_equal(this->lookback_, candles.size()))
            {
                throw std::invalid_argument("RuleStrategy: the rule needs " + std::to_string(this->lookback_)
                                            + " warm-up candles but only " + std::to_string(candles.size())
                                            + " are available");
            }
        }

        Signal next(const std::vector<Candle> &candles, int i) const override;
    };

} // namespace st
