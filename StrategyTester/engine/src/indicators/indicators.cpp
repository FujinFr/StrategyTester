#include "indicators/indicators.hpp"
#include <numeric>

double st::sma(const std::vector<double> &close, int i, int period)
{
    // not enough periods to analyze OR indexes not right
    if (i + 1 < period)
        return -1;

    // Sums the doubles from the beginning of the 'period' index (excluded) until 'i + 1' is reached
    double total = std::accumulate(close.begin() + i - period + 1, close.begin() + i + 1, 0.00);

    return total / period; 
}
