#pragma once

#include "rules/node.hpp"

#include <memory>
#include <string>

namespace st
{

    // The two trees a rule describes. shortRule is null when the rule has no "short".
    struct ParsedRule
    {
        std::unique_ptr<BoolNode> longRule;
        std::unique_ptr<BoolNode> shortRule;
    };

    // Parses a rule JSON (schema/strategy-rule.schema.json, version 1) into its AST.
    // Throws std::invalid_argument with the JSON path of the faulty node
    // ("long.left.period: ..."). The C++ is the authority: it never trusts
    // that the backend validated the JSON first.
    ParsedRule parseRule(const std::string &json);
} // namespace st
