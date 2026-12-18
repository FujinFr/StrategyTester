#include "rules/parser/rule_parser.hpp"

#include "indicators/ad/ad_node.hpp"
#include "indicators/adosc/adosc_node.hpp"
#include "indicators/aroon/aroon_node.hpp"
#include "indicators/avgprice/avgprice_node.hpp"
#include "indicators/atr/atr_node.hpp"
#include "indicators/bbands/bbands_node.hpp"
#include "indicators/macd/macd_node.hpp"
#include "indicators/medprice/medprice_node.hpp"
#include "indicators/mfi/mfi_node.hpp"
#include "indicators/obv/obv_node.hpp"
#include "indicators/sar/sar_node.hpp"
#include "indicators/trange/trange_node.hpp"
#include "indicators/typprice/typprice_node.hpp"
#include "indicators/ultosc/ultosc_node.hpp"
#include "indicators/wclprice/wclprice_node.hpp"
#include "indicators/stoch/stoch_node.hpp"
#include "indicators/stoch/stoch_output.hpp"
#include "indicators/stochrsi/stochrsi_node.hpp"
#include "indicators/natr/natr_node.hpp"
#include "indicators/adx/adx_node.hpp"
#include "indicators/adxr/adxr_node.hpp"
#include "indicators/cci/cci_node.hpp"
#include "indicators/willr/willr_node.hpp"
#include "indicators/dx/dx_node.hpp"
#include "indicators/ema/ema_node.hpp"
#include "indicators/rsi/rsi_node.hpp"
#include "indicators/wma/wma_node.hpp"
#include "indicators/dema/dema_node.hpp"
#include "indicators/tema/tema_node.hpp"
#include "indicators/trima/trima_node.hpp"
#include "indicators/kama/kama_node.hpp"
#include "indicators/linearreg/linearreg_node.hpp"
#include "indicators/stddev/stddev_node.hpp"
#include "indicators/max/max_node.hpp"
#include "indicators/min/min_node.hpp"
#include "indicators/sum/sum_node.hpp"
#include "indicators/roc/roc_node.hpp"
#include "indicators/rocp/rocp_node.hpp"
#include "indicators/mom/mom_node.hpp"
#include "indicators/cmo/cmo_node.hpp"
#include "indicators/trix/trix_node.hpp"
#include "indicators/sma/sma_node.hpp"
#include "indicators/talib/talib_series.hpp"
#include "rules/conditions/between/between_node.hpp"
#include "rules/conditions/compare/compare_node.hpp"
#include "rules/conditions/cross/cross_node.hpp"
#include "rules/conditions/trend/trend_node.hpp"
#include "rules/logic/and_or/and_or_node.hpp"
#include "rules/logic/not/not_node.hpp"
#include "rules/values/arith/arith_node.hpp"
#include "rules/values/const/const_node.hpp"
#include "rules/values/field/field_node.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <initializer_list>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace st {

    namespace {

        using json = nlohmann::json;

        constexpr int kSchemaVersion = 1;
        constexpr int kMaxPeriod = 5000; // schema $defs/period
        constexpr std::size_t kMinOperands = 2;
        constexpr std::size_t kMaxOperands = 16;
        constexpr int kMaxDepth = 64; // nesting cap: deeper JSON would overflow the stack in the recursion
        constexpr std::size_t kMaxRuleBytes = 64 * 1024; // a rule is a few KB; bounds parse time and memory
        constexpr int kMaxNodes = 256; // each node holds an n-double cache: bounds memory to 256 x n x 8 bytes

        // Keys each node type may carry besides "type" (schema: additionalProperties false).
        // A typo like "sources" or "inclusif" would otherwise silently fall back to a default.
        const std::unordered_map<std::string, std::vector<std::string>> kAllowedKeys = {
            {"const", {"value"}}, {"field", {"name"}},
            {"add", {"left", "right"}}, {"sub", {"left", "right"}}, {"mul", {"left", "right"}}, {"div", {"left", "right"}},
            {"sma", {"source", "period"}}, {"ema", {"source", "period"}}, {"rsi", {"source", "period"}},
            {"wma", {"source", "period"}}, {"dema", {"source", "period"}}, {"tema", {"source", "period"}}, {"trima", {"source", "period"}},
            {"kama", {"source", "period"}}, {"linearreg", {"source", "period"}}, {"stddev", {"source", "period"}}, {"max", {"source", "period"}},
            {"min", {"source", "period"}}, {"sum", {"source", "period"}}, {"roc", {"source", "period"}}, {"rocp", {"source", "period"}},
            {"mom", {"source", "period"}}, {"cmo", {"source", "period"}}, {"trix", {"source", "period"}},
            {"macd", {"source", "fast_period", "slow_period", "signal_period", "output"}},
            {"bbands", {"source", "period", "stddev_up", "stddev_down", "output"}},
            {"stoch", {"fastk_period", "slowk_period", "slowd_period", "output"}},
            {"stochrsi", {"source", "period", "fastk_period", "fastd_period", "output"}},
            {"aroon", {"period", "output"}},
            {"trange", {}}, {"obv", {}}, {"ad", {}},
            {"avgprice", {}}, {"medprice", {}}, {"typprice", {}}, {"wclprice", {}},
            {"adosc", {"fast_period", "slow_period"}}, {"mfi", {"period"}},
            {"sar", {"acceleration", "maximum"}}, {"ultosc", {"period1", "period2", "period3"}},
            {"atr", {"period"}}, {"natr", {"period"}}, {"adx", {"period"}}, {"adxr", {"period"}}, {"cci", {"period"}}, {"willr", {"period"}}, {"dx", {"period"}},
            {"gt", {"left", "right"}}, {"gte", {"left", "right"}}, {"lt", {"left", "right"}},
            {"lte", {"left", "right"}}, {"eq", {"left", "right"}}, {"neq", {"left", "right"}},
            {"crosses_above", {"left", "right"}}, {"crosses_below", {"left", "right"}},
            {"between", {"value", "low", "high", "inclusive"}},
            {"rising", {"source", "lookback"}}, {"falling", {"source", "lookback"}},
            {"and", {"operands"}}, {"or", {"operands"}}, {"not", {"operand"}}};

        thread_local int currentDepth = 0;
        thread_local int nodeCount = 0;

        // RAII: one level deeper for the lifetime of a parseValue/parseBool frame
        struct DepthGuard
        {
            explicit DepthGuard(const std::string &path)
            {
                if (++nodeCount > kMaxNodes)
                {
                    throw std::invalid_argument(path + ": rule has more than " + std::to_string(kMaxNodes) + " nodes");
                }
                if (++currentDepth > kMaxDepth)
                {
                    --currentDepth;
                    throw std::invalid_argument(path + ": rule nested deeper than " + std::to_string(kMaxDepth) + " levels");
                }
            }
            ~DepthGuard() { --currentDepth; }
            DepthGuard(const DepthGuard &) = delete;
            DepthGuard &operator=(const DepthGuard &) = delete;
        };

        [[noreturn]] void fail(const std::string &path, const std::string &why)
        {
            throw std::invalid_argument(path + ": " + why);
        }

        const json &member(const json &node, const char *key, const std::string &path)
        {
            const auto it = node.find(key);
            if (it == node.end())
            {
                fail(path, std::string("missing \"") + key + "\"");
            }
            return *it;
        }

        std::string typeOf(const json &node, const std::string &path)
        {
            if (!node.is_object())
            {
                fail(path, "expected a node object {\"type\": ...}");
            }
            const json &type = member(node, "type", path);
            if (!type.is_string())
            {
                fail(path + ".type", "expected a string");
            }
            return type.get<std::string>();
        }

        [[noreturn]] void unknownType(const std::string &type, const std::string &path)
        {
            fail(path + ".type", "unknown '" + type + "'");
        }

        [[noreturn]] void notACondition(const std::string &type, const std::string &path)
        {
            fail(path + ".type", "'" + type + "' is not a condition (expected gt, crosses_above, and, ...)");
        }

        // how a node position refuses a type it does not build
        using Refusal = void (*)(const std::string &type, const std::string &path);

        void requireOnlyKeys(const json &node, const std::vector<std::string> &allowed, const std::string &path)
        {
            for (const auto &[key, value] : node.items())
            {
                if (key != "type" && std::find(allowed.begin(), allowed.end(), key) == allowed.end())
                {
                    fail(path + "." + key, "unknown key");
                }
            }
        }

        // the node's type, after checking it carries no key its type does not define. Every type the parser
        // builds has a row in kAllowedKeys (test_parser checks them all with a stray key), so a type without
        // one is refused here with the position's own message (`refuse`), never let through unchecked.
        std::string checkedTypeOf(const json &node, const std::string &path, Refusal refuse)
        {
            std::string type = typeOf(node, path);
            const auto it = kAllowedKeys.find(type);
            if (it == kAllowedKeys.end())
            {
                refuse(type, path);
                // `Refusal` cannot carry [[noreturn]]: never dereference end() if a refusal ever returns
                throw std::logic_error("parser refusal returned for type '" + type + "'");
            }
            requireOnlyKeys(node, it->second, path);
            return type;
        }

        // integer in [1, 5000]; a float like 14.5 is refused, not truncated
        int periodOf(const json &node, const char *key, const std::string &path)
        {
            const json &value = member(node, key, path);
            const std::string at = path + "." + key;
            if (!value.is_number_integer())
            {
                fail(at, "expected an integer");
            }
            if (value.is_number_unsigned() && value.get<unsigned long long>() > static_cast<unsigned long long>(kMaxPeriod))
            {
                fail(at, "must be in [1, " + std::to_string(kMaxPeriod) + "], got " + std::to_string(value.get<unsigned long long>()));
            }
            const long long period = value.get<long long>();
            if (period < 1 || period > kMaxPeriod)
            {
                fail(at, "must be in [1, " + std::to_string(kMaxPeriod) + "], got " + std::to_string(period));
            }
            return static_cast<int>(period);
        }

        // like periodOf, but an absent key gives `defaultValue` (schema defaults)
        int optionalPeriodOf(const json &node, const char *key, const std::string &path, int defaultValue)
        {
            return node.find(key) != node.end() ? periodOf(node, key, path) : defaultValue;
        }

        // finite number in ]0, upper]; an absent key gives `defaultValue`. The error names the bound.
        double boundedNumberOf(const json &node, const char *key, const std::string &path, double defaultValue,
                               double upper)
        {
            const auto it = node.find(key);
            if (it == node.end())
            {
                return defaultValue;
            }
            const std::string at = path + "." + key;
            if (!it->is_number())
            {
                fail(at, "expected a number");
            }
            const double value = it->get<double>();
            if (!std::isfinite(value) || value <= 0.0 || value > upper)
            {
                std::ostringstream bound;
                bound << "must be in ]0, " << upper << "]";
                fail(at, bound.str());
            }
            return value;
        }

        // finite number in ]0, 1000] (schema $defs/positiveNumber)
        double positiveNumberOf(const json &node, const char *key, const std::string &path, double defaultValue)
        {
            return boundedNumberOf(node, key, path, defaultValue, kMaxPositiveNumber);
        }

        // finite number in ]0, 1] (schema: exclusiveMinimum 0, maximum 1)
        double unitStepOf(const json &node, const char *key, const std::string &path, double defaultValue)
        {
            return boundedNumberOf(node, key, path, defaultValue, kMaxUnitStep);
        }

        // the string at `key` mapped to its enum; `choices` keeps the schema's order for the error message
        template <typename Enum>
        Enum enumOf(const json &node, const char *key, const std::string &path,
                    const std::vector<std::pair<std::string, Enum>> &choices)
        {
            const json &value = member(node, key, path);
            if (value.is_string())
            {
                const std::string &name = value.get_ref<const std::string &>();
                for (const auto &choice : choices)
                {
                    if (choice.first == name)
                    {
                        return choice.second;
                    }
                }
            }
            std::string expected;
            for (const auto &choice : choices)
            {
                expected += (expected.empty() ? "" : "|") + choice.first;
            }
            fail(path + "." + key, "expected " + expected);
        }

        std::unique_ptr<ValueNode> parseValue(const json &node, const std::string &path);
        std::unique_ptr<BoolNode> parseBool(const json &node, const std::string &path);

        // "source" is optional and defaults to close (schema/README.md, rule 4)
        std::unique_ptr<ValueNode> sourceOf(const json &node, const std::string &path)
        {
            const auto it = node.find("source");
            if (it == node.end())
            {
                return std::make_unique<FieldNode>(Field::Close);
            }
            return parseValue(*it, path + ".source");
        }

        Field fieldOf(const json &node, const std::string &path)
        {
            static const std::vector<std::pair<std::string, Field>> fields = {
                {"open", Field::Open}, {"high", Field::High}, {"low", Field::Low},
                {"close", Field::Close}, {"volume", Field::Volume}};
            return enumOf(node, "name", path, fields);
        }

        // TA-Lib's own limits (RSI period >= 2...) are checked by the node ctors:
        // re-throw them with the JSON path so the message points at the node
        template <typename Build>
        std::unique_ptr<ValueNode> withPath(const std::string &path, Build build)
        {
            try
            {
                return build();
            }
            catch (const std::invalid_argument &e)
            {
                fail(path, e.what());
            }
        }

        // single-series indicator: optional source (default close) + period
        template <typename Node>
        std::unique_ptr<ValueNode> periodNode(const json &node, const std::string &path)
        {
            std::unique_ptr<ValueNode> source = sourceOf(node, path);
            const int period = periodOf(node, "period", path);
            return withPath(path, [&] { return std::make_unique<Node>(std::move(source), period); });
        }

        // leaf with a single required period and no source (atr, natr, adx, adxr, cci, willr, dx, mfi)
        template <typename Node>
        std::unique_ptr<ValueNode> hlcNode(const json &node, const std::string &path)
        {
            const int period = periodOf(node, "period", path);
            return withPath(path, [&] { return std::make_unique<Node>(period); });
        }

        // MACD: optional source + 3 optional periods (schema defaults 12/26/9) + required output
        std::unique_ptr<ValueNode> macdNode(const json &node, const std::string &path)
        {
            static const std::vector<std::pair<std::string, MacdOutput>> outputs = {
                {"macd", MacdOutput::Macd}, {"signal", MacdOutput::Signal}, {"hist", MacdOutput::Hist}};
            std::unique_ptr<ValueNode> source = sourceOf(node, path);
            const int fast = optionalPeriodOf(node, "fast_period", path, 12);
            const int slow = optionalPeriodOf(node, "slow_period", path, 26);
            const int signal = optionalPeriodOf(node, "signal_period", path, 9);
            const MacdOutput output = enumOf(node, "output", path, outputs);
            return withPath(path, [&] { return std::make_unique<MacdNode>(std::move(source), fast, slow, signal, output); });
        }

        // Bollinger bands: optional source, required period, band widths default to 2, required output
        std::unique_ptr<ValueNode> bbandsNode(const json &node, const std::string &path)
        {
            static const std::vector<std::pair<std::string, BbandsOutput>> outputs = {
                {"upper", BbandsOutput::Upper}, {"middle", BbandsOutput::Middle}, {"lower", BbandsOutput::Lower}};
            std::unique_ptr<ValueNode> source = sourceOf(node, path);
            const int period = periodOf(node, "period", path);
            const double devUp = positiveNumberOf(node, "stddev_up", path, 2.0);
            const double devDown = positiveNumberOf(node, "stddev_down", path, 2.0);
            const BbandsOutput output = enumOf(node, "output", path, outputs);
            return withPath(path, [&] {
                return std::make_unique<BbandsNode>(std::move(source), period, devUp, devDown, output);
            });
        }

        // The "k" | "d" output shared by stoch and stochrsi
        StochOutput stochOutputOf(const json &node, const std::string &path)
        {
            static const std::vector<std::pair<std::string, StochOutput>> outputs = {
                {"k", StochOutput::K}, {"d", StochOutput::D}};
            return enumOf(node, "output", path, outputs);
        }

        // Slow stochastic: 3 optional periods (schema defaults 14/3/3) + required output; reads high/low/close
        std::unique_ptr<ValueNode> stochNode(const json &node, const std::string &path)
        {
            const int fastK = optionalPeriodOf(node, "fastk_period", path, 14);
            const int slowK = optionalPeriodOf(node, "slowk_period", path, 3);
            const int slowD = optionalPeriodOf(node, "slowd_period", path, 3);
            const StochOutput output = stochOutputOf(node, path);
            return withPath(path, [&] { return std::make_unique<StochNode>(fastK, slowK, slowD, output); });
        }

        // Stochastic of the RSI: optional source + 3 optional periods (TA-Lib defaults 14/5/3) + required output
        std::unique_ptr<ValueNode> stochRsiNode(const json &node, const std::string &path)
        {
            std::unique_ptr<ValueNode> source = sourceOf(node, path);
            const int period = optionalPeriodOf(node, "period", path, 14);
            const int fastK = optionalPeriodOf(node, "fastk_period", path, 5);
            const int fastD = optionalPeriodOf(node, "fastd_period", path, 3);
            const StochOutput output = stochOutputOf(node, path);
            return withPath(path, [&] {
                return std::make_unique<StochRsiNode>(std::move(source), period, fastK, fastD, output);
            });
        }

        // Aroon: required period (no default in the schema) + required output; reads high/low
        std::unique_ptr<ValueNode> aroonNode(const json &node, const std::string &path)
        {
            static const std::vector<std::pair<std::string, AroonOutput>> outputs = {
                {"up", AroonOutput::Up}, {"down", AroonOutput::Down}, {"osc", AroonOutput::Osc}};
            const int period = periodOf(node, "period", path);
            const AroonOutput output = enumOf(node, "output", path, outputs);
            return withPath(path, [&] { return std::make_unique<AroonNode>(period, output); });
        }

        // leaf with no parameter at all (trange, obv, ad, price transforms): checkedTypeOf already refused
        // any extra key (test_parser checks every leaf type)
        template <typename Node>
        std::unique_ptr<ValueNode> leafNode(const json &, const std::string &)
        {
            return std::make_unique<Node>();
        }

        // Chaikin A/D oscillator: 2 optional periods (schema defaults 3/10); fast < slow is checked by the node
        std::unique_ptr<ValueNode> adoscNode(const json &node, const std::string &path)
        {
            const int fast = optionalPeriodOf(node, "fast_period", path, 3);
            const int slow = optionalPeriodOf(node, "slow_period", path, 10);
            return withPath(path, [&] { return std::make_unique<AdoscNode>(fast, slow); });
        }

        // Parabolic SAR: 2 optional steps (schema defaults 0.02 / 0.2); acceleration <= maximum is checked by the node
        std::unique_ptr<ValueNode> sarNode(const json &node, const std::string &path)
        {
            const double acceleration = unitStepOf(node, "acceleration", path, 0.02);
            const double maximum = unitStepOf(node, "maximum", path, 0.2);
            return withPath(path, [&] { return std::make_unique<SarNode>(acceleration, maximum); });
        }

        // Ultimate oscillator: 3 optional periods (schema defaults 7/14/28); strictly increasing is checked by the node
        std::unique_ptr<ValueNode> ultoscNode(const json &node, const std::string &path)
        {
            const int period1 = optionalPeriodOf(node, "period1", path, 7);
            const int period2 = optionalPeriodOf(node, "period2", path, 14);
            const int period3 = optionalPeriodOf(node, "period3", path, 28);
            return withPath(path, [&] { return std::make_unique<UltoscNode>(period1, period2, period3); });
        }

        using ValueBuilder = std::unique_ptr<ValueNode> (*)(const json &, const std::string &);

        std::unique_ptr<ValueNode> parseValue(const json &node, const std::string &path)
        {
            static const std::unordered_map<std::string, Op> arith = {
                {"add", Op::Add}, {"sub", Op::Sub}, {"mul", Op::Mul}, {"div", Op::Div}};

            const DepthGuard guard(path);
            const std::string type = checkedTypeOf(node, path, &unknownType);
            if (type == "const")
            {
                const json &value = member(node, "value", path);
                if (!value.is_number() || !std::isfinite(value.get<double>()))
                {
                    fail(path + ".value", "expected a finite number");
                }
                return std::make_unique<ConstNode>(value.get<double>());
            }
            if (type == "field")
            {
                return std::make_unique<FieldNode>(fieldOf(node, path));
            }
            if (const auto op = arith.find(type); op != arith.end())
            {
                return std::make_unique<ArithNode>(parseValue(member(node, "left", path), path + ".left"),
                                                   parseValue(member(node, "right", path), path + ".right"),
                                                   op->second);
            }
            // single-series, single-period indicators: one row per schema type
            static const std::unordered_map<std::string, ValueBuilder> periodNodes = {
                {"sma", &periodNode<SmaNode>},
                {"ema", &periodNode<EmaNode>},
                {"rsi", &periodNode<RsiNode>},
                {"wma", &periodNode<WmaNode>},
                {"dema", &periodNode<DemaNode>},
                {"tema", &periodNode<TemaNode>},
                {"trima", &periodNode<TrimaNode>},
                {"kama", &periodNode<KamaNode>},
                {"linearreg", &periodNode<LinearregNode>},
                {"stddev", &periodNode<StddevNode>},
                {"max", &periodNode<MaxNode>},
                {"min", &periodNode<MinNode>},
                {"sum", &periodNode<SumNode>},
                {"roc", &periodNode<RocNode>},
                {"rocp", &periodNode<RocpNode>},
                {"mom", &periodNode<MomNode>},
                {"cmo", &periodNode<CmoNode>},
                {"trix", &periodNode<TrixNode>},
            };
            if (const auto build = periodNodes.find(type); build != periodNodes.end())
            {
                return build->second(node, path);
            }
            // multi-output indicators: one node, "output" picks the series
            static const std::unordered_map<std::string, ValueBuilder> multiOutputNodes = {
                {"macd", &macdNode},
                {"bbands", &bbandsNode},
                {"stoch", &stochNode},
                {"stochrsi", &stochRsiNode},
                {"aroon", &aroonNode},
            };
            if (const auto build = multiOutputNodes.find(type); build != multiOutputNodes.end())
            {
                return build->second(node, path);
            }
            // leaves: no source, they read the candles directly
            static const std::unordered_map<std::string, ValueBuilder> leafNodes = {
                {"atr", &hlcNode<AtrNode>},
                {"natr", &hlcNode<NatrNode>},
                {"adx", &hlcNode<AdxNode>},
                {"adxr", &hlcNode<AdxrNode>},
                {"cci", &hlcNode<CciNode>},
                {"willr", &hlcNode<WillrNode>},
                {"dx", &hlcNode<DxNode>},
                {"mfi", &hlcNode<MfiNode>},
                {"ultosc", &ultoscNode},
                {"adosc", &adoscNode},
                {"sar", &sarNode},
                {"trange", &leafNode<TrangeNode>},
                {"obv", &leafNode<ObvNode>},
                {"ad", &leafNode<AdNode>},
                {"avgprice", &leafNode<AvgpriceNode>},
                {"medprice", &leafNode<MedpriceNode>},
                {"typprice", &leafNode<TyppriceNode>},
                {"wclprice", &leafNode<WclpriceNode>},
            };
            if (const auto build = leafNodes.find(type); build != leafNodes.end())
            {
                return build->second(node, path);
            }
            unknownType(type, path);
        }

        std::unique_ptr<BoolNode> parseBool(const json &node, const std::string &path)
        {
            static const std::unordered_map<std::string, CompareOp> compare = {
                {"gt", CompareOp::Gt}, {"gte", CompareOp::Gte}, {"lt", CompareOp::Lt},
                {"lte", CompareOp::Lte}, {"eq", CompareOp::Eq}, {"neq", CompareOp::Neq}};

            const DepthGuard guard(path);
            const std::string type = checkedTypeOf(node, path, &notACondition);
            if (const auto op = compare.find(type); op != compare.end())
            {
                return std::make_unique<CompareNode>(parseValue(member(node, "left", path), path + ".left"),
                                                     parseValue(member(node, "right", path), path + ".right"),
                                                     op->second);
            }
            if (type == "crosses_above" || type == "crosses_below")
            {
                return std::make_unique<CrossNode>(parseValue(member(node, "left", path), path + ".left"),
                                                   parseValue(member(node, "right", path), path + ".right"),
                                                   type == "crosses_above" ? CrossDir::Above : CrossDir::Below);
            }
            if (type == "between")
            {
                bool inclusive = true;
                if (const auto it = node.find("inclusive"); it != node.end())
                {
                    if (!it->is_boolean())
                    {
                        fail(path + ".inclusive", "expected a boolean");
                    }
                    inclusive = it->get<bool>();
                }
                return std::make_unique<BetweenNode>(parseValue(member(node, "value", path), path + ".value"),
                                                     parseValue(member(node, "low", path), path + ".low"),
                                                     parseValue(member(node, "high", path), path + ".high"),
                                                     inclusive);
            }
            if (type == "rising" || type == "falling")
            {
                const int lookback = optionalPeriodOf(node, "lookback", path, 1);
                return std::make_unique<TrendNode>(parseValue(member(node, "source", path), path + ".source"),
                                                   type == "rising" ? TrendDir::Rising : TrendDir::Falling,
                                                   lookback);
            }
            if (type == "and" || type == "or")
            {
                const json &operands = member(node, "operands", path);
                if (!operands.is_array() || operands.size() < kMinOperands || operands.size() > kMaxOperands)
                {
                    fail(path + ".operands", "expected an array of 2 to 16 conditions");
                }
                std::vector<std::unique_ptr<BoolNode>> children;
                children.reserve(operands.size());
                for (std::size_t k = 0; k < operands.size(); k++)
                {
                    children.push_back(parseBool(operands[k], path + ".operands[" + std::to_string(k) + "]"));
                }
                return std::make_unique<AndOrNode>(std::move(children), type == "and" ? LogicOp::And : LogicOp::Or);
            }
            if (type == "not")
            {
                return std::make_unique<NotNode>(parseBool(member(node, "operand", path), path + ".operand"));
            }
            notACondition(type, path);
        }

    } // namespace

    ParsedRule parseRule(const std::string &text)
    {
        if (text.size() > kMaxRuleBytes)
        {
            fail("$", "rule is " + std::to_string(text.size()) + " bytes, max " + std::to_string(kMaxRuleBytes));
        }
        nodeCount = 0;
        json root;
        try
        {
            root = json::parse(text);
        }
        catch (const json::parse_error &e)
        {
            fail("$", std::string("invalid JSON (") + e.what() + ")");
        }
        if (!root.is_object())
        {
            fail("$", "expected an object");
        }

        requireOnlyKeys(root, {"version", "name", "description", "long", "short"}, "$");
        const json &version = member(root, "version", "$");
        // JSON Schema `const: 1` also accepts 1.0
        if (!version.is_number() || version.get<double>() != kSchemaVersion)
        {
            fail("version", "expected " + std::to_string(kSchemaVersion));
        }

        ParsedRule rule;
        rule.longRule = parseBool(member(root, "long", "$"), "long");
        if (const auto it = root.find("short"); it != root.end())
        {
            rule.shortRule = parseBool(*it, "short");
        }
        return rule;
    }
}
