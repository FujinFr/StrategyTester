#include "./rule_strategy.hpp"

#include <memory>
#include <vector>

namespace st
{
    Signal RuleStrategy::next(const std::vector<Candle> &candles, int i) const
    {
        if (candles.data() != this->preparedData_ || candles.size() != this->preparedSize_)
        {
            throw std::logic_error("RuleStrategy: next() called with other candles than the ones it was prepared on");
        }

        if (i < this->lookback_)
        {
            return Signal::Flat;
        }

        const bool longSignal = this->longRule_->eval(candles, i);
        const bool shortSignal = this->shortRule_ ? this->shortRule_->eval(candles, i) : false;
        
        if (longSignal && shortSignal)
        {
            return Signal::Flat;
        }
        else if (longSignal)
        {
            return Signal::Long;
        }
        else if (shortSignal)
        {
            return Signal::Short;
        }
        else
        {
            return Signal::Flat;
        }
    }

} // namespace st