#pragma once

namespace st
{

    // The two series TA_STOCH and TA_STOCHRSI produce; the schema's "output" selects one.
    // Shared by StochNode and StochRsiNode, which are otherwise independent.
    enum class StochOutput
    {
        K,
        D
    };
} // namespace st
