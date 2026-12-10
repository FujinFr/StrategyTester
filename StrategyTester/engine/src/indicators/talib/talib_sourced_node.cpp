#include "indicators/talib/talib_sourced_node.hpp"

#include <stdexcept>
#include <utility>

namespace st
{

    TalibSourcedNode::TalibSourcedNode(const std::string &name, std::unique_ptr<ValueNode> source)
        : source_(std::move(source))
    {
        if (source_ == nullptr)
        {
            throw std::invalid_argument(name + ": source cannot be null");
        }
    }

    double TalibSourcedNode::eval(const std::vector<Candle> &, int i) const
    {
        return cache_[i];
    }
} // namespace st
