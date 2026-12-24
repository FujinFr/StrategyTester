//! Does a tweet talk about this token, or about a look-alike?

/// Length of a Solana address in base58.
const ADDRESS_CHARS: std::ops::RangeInclusive<usize> = 32..=44;
/// Pump.fun ends every address with this: sharing it says nothing.
const COMMON_SUFFIX: &str = "pump";
/// Characters people check at each end of an address, and that a forger therefore reproduces.
const CHECKED_CHARS: usize = 4;

/// What the text of a tweet says about a token.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TokenMention {
    /// The exact address: this token and no other.
    Address,
    /// The ticker without the address. Anyone can create another token with the same ticker.
    TickerOnly,
    /// Neither.
    Absent,
    /// An address made to be mistaken for the token's. Wins over an exact mention: showing both is part of the trick.
    LookAlike {
        /// The address of the tweet.
        address: String,
    },
}

/// Looks for the address, then the ticker, of a token in a text.
pub fn find_mention(text: &str, mint: &str, ticker: &str) -> TokenMention {
    let addresses = || addresses(text);
    if let Some(address) = addresses().find(|found| is_look_alike(found, mint)) {
        return TokenMention::LookAlike {
            address: address.to_owned(),
        };
    }
    if addresses().any(|found| found == mint) {
        return TokenMention::Address;
    }
    if mentions_ticker(text, ticker) {
        return TokenMention::TickerOnly;
    }
    TokenMention::Absent
}

/// Every run of base58 characters with the length of an address.
fn addresses(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !is_base58(c))
        .filter(|word| ADDRESS_CHARS.contains(&word.len()))
}

/// Base58 leaves out `0`, `O`, `I` and `l`.
fn is_base58(c: char) -> bool {
    c.is_ascii_alphanumeric() && !matches!(c, '0' | 'O' | 'I' | 'l')
}

/// Another address with the same start or the same end: by chance, one in ten million.
fn is_look_alike(address: &str, mint: &str) -> bool {
    if address == mint {
        return false;
    }
    let ends = |full: &str| {
        let own = full.strip_suffix(COMMON_SUFFIX).unwrap_or(full).as_bytes();
        let first = own.first_chunk::<CHECKED_CHARS>().copied();
        first.zip(own.last_chunk::<CHECKED_CHARS>().copied())
    };
    match (ends(address), ends(mint)) {
        (Some((first, last)), Some((mint_first, mint_last))) => {
            first == mint_first || last == mint_last
        }
        _ => false,
    }
}

/// `$PEPE` in any case, or the bare word in the exact case of the ticker (`CAT` is not a cat).
fn mentions_ticker(text: &str, ticker: &str) -> bool {
    let ticker = ticker.trim().trim_start_matches('$');
    if ticker.is_empty() {
        return false;
    }
    let cashtag = format!("${}", ticker.to_lowercase());
    has_word(text, ticker) || has_word(&text.to_lowercase(), &cashtag)
}

/// `word` not glued to other letters or digits.
fn has_word(text: &str, word: &str) -> bool {
    text.match_indices(word).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let after = text[at + word.len()..].chars().next();
        ![before, after]
            .into_iter()
            .flatten()
            .any(char::is_alphanumeric)
    })
}
