#!/usr/bin/env bash
# lib.sh -- Shared helper functions for the DonationTracker demo.
#
# Provides: colored output, Ethereum JSON-RPC wrappers, ABI encoding
# utilities, and Hardhat time manipulation.
#
# Sourced by run_demo.sh -- not executed directly.

# ── Formatting ───────────────────────────────────────────────

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

section() {
    echo ""
    echo -e "${BLUE}==============================================================${NC}"
    echo -e "${BLUE}  $1${NC}"
    echo -e "${BLUE}==============================================================${NC}"
    echo ""
}

step() {
    echo -e "${CYAN}-> $1${NC}"
}

# info <label> [value]
info() {
    if [ -n "${2:-}" ]; then
        echo -e "   ${BOLD}$1${NC} $2"
    else
        echo -e "   $1"
    fi
}

success() {
    echo -e "   ${GREEN}$1${NC}"
}

error() {
    echo -e "   ${RED}ERROR: $1${NC}" >&2
}

warn() {
    echo -e "   ${YELLOW}$1${NC}"
}

# ── Configuration ────────────────────────────────────────────

EVM_RPC_URL="${RPC_URL:-http://localhost:41545}"

# Create a funded account using the starter pack's eth.sh script,
# then impersonate it on the Hardhat node so eth_sendTransaction works.
# Returns the address on stdout.
# Usage: addr=$(create_funded_account <label> <eth_amount>)
create_funded_account() {
    local label="$1"
    local amount="${2:-100}"

    local output
    output=$(sh "${ETH_STARTER_PACK_DIR}/eth.sh" create-account "$amount" 2>/dev/null)

    # eth.sh output: "  Address: 0x..." and "  Private key: 0x..."
    local address
    address=$(echo "$output" | grep -i "address" | head -1 | grep -oE '0x[0-9a-fA-F]{40}')

    if [ -z "$address" ]; then
        error "Failed to create account for ${label}"
        error "Output: ${output}"
        exit 1
    fi

    # Impersonate the account so the Hardhat node accepts
    # eth_sendTransaction from this address without a private key
    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "hardhat_impersonateAccount",
    "params": ["${address}"],
    "id": 1
}
JSONEOF
)
    curl -s -X POST "${EVM_RPC_URL}" \
        -H "Content-Type: application/json" \
        -d "$payload" > /dev/null

    # Ensure account balance is set on the local node (Docker Compose progress output
    # on stderr can interfere with eth.sh's internal address/JSON parsing).
    local wei_hex
    wei_hex=$(python3 -c "print('0x' + format(int('${amount}') * 10**18, 'x'))")
    local bal_payload
    bal_payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "hardhat_setBalance",
    "params": ["${address}", "${wei_hex}"],
    "id": 1
}
JSONEOF
)
    curl -s -X POST "${EVM_RPC_URL}" \
        -H "Content-Type: application/json" \
        -d "$bal_payload" > /dev/null

    echo "$address"
}

# ── Ethereum JSON-RPC ────────────────────────────────────────

# Low-level RPC call. Returns the full JSON response.
# Usage: eth_rpc '{"method":"eth_call",...}'
eth_rpc() {
    local payload="$1"
    curl -s -X POST "${EVM_RPC_URL}" \
        -H "Content-Type: application/json" \
        -d "$payload"
}

# Send a transaction using Hardhat's unlocked account (no signing needed).
# Usage: eth_send_tx <to_address> <calldata> [value_hex]
eth_send_tx() {
    local to="$1"
    local data="$2"
    local value="${3:-0x0}"

    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_sendTransaction",
    "params": [{
        "from": "${EVM_ACCOUNT}",
        "to": "${to}",
        "gas": "0x300000",
        "data": "${data}",
        "value": "${value}"
    }],
    "id": 1
}
JSONEOF
)

    local result
    result=$(eth_rpc "$payload")

    local tx_hash
    tx_hash=$(echo "$result" | jq -r '.result // empty')

    if [ -z "$tx_hash" ]; then
        local err_msg
        err_msg=$(echo "$result" | jq -r '.error.message // "unknown error"')
        error "eth_sendTransaction failed: $err_msg" >&2
        return 1
    fi

    echo "$tx_hash"
}

# Send a transaction from a specific account (for donor operations).
# Usage: eth_send_tx_from <from_address> <to_address> <calldata> [value_hex]
eth_send_tx_from() {
    local from="$1"
    local to="$2"
    local data="$3"
    local value="${4:-0x0}"

    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_sendTransaction",
    "params": [{
        "from": "${from}",
        "to": "${to}",
        "gas": "0x300000",
        "data": "${data}",
        "value": "${value}"
    }],
    "id": 1
}
JSONEOF
)

    local result
    result=$(eth_rpc "$payload")

    local tx_hash
    tx_hash=$(echo "$result" | jq -r '.result // empty')

    if [ -z "$tx_hash" ]; then
        local err_msg
        err_msg=$(echo "$result" | jq -r '.error.message // "unknown error"')
        error "eth_sendTransaction failed: $err_msg" >&2
        return 1
    fi

    echo "$tx_hash"
}

# Wait for a transaction receipt and return gas used (decimal).
# Usage: gas=$(eth_get_receipt <tx_hash>)
eth_get_receipt() {
    local tx_hash="$1"
    local attempts=0

    while [ $attempts -lt 30 ]; do
        local payload
        payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_getTransactionReceipt",
    "params": ["${tx_hash}"],
    "id": 1
}
JSONEOF
)
        local result
        result=$(eth_rpc "$payload")

        local status
        status=$(echo "$result" | jq -r '.result.status // empty')

        if [ -n "$status" ]; then
            if [ "$status" = "0x1" ]; then
                local gas_used
                gas_used=$(echo "$result" | jq -r '.result.gasUsed')
                printf "%d" "$gas_used"
                return 0
            else
                error "Transaction reverted (status: ${status})"
                return 1
            fi
        fi

        sleep 0.5
        ((attempts++))
    done

    error "Timed out waiting for receipt"
    return 1
}

# Call a view function (no gas cost).
# Usage: result=$(eth_call <to_address> <calldata>)
eth_call() {
    local to="$1"
    local data="$2"

    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_call",
    "params": [{
        "to": "${to}",
        "data": "${data}"
    }, "latest"],
    "id": 1
}
JSONEOF
)

    local result
    result=$(eth_rpc "$payload")
    echo "$result" | jq -r '.result // empty'
}

# Deploy a contract from bytecode. Returns the contract address.
# Prints gas used to stderr so caller can capture address from stdout.
# Usage: address=$(eth_deploy <bytecode_with_0x_prefix>)
eth_deploy() {
    local bytecode="$1"

    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_sendTransaction",
    "params": [{
        "from": "${EVM_ACCOUNT}",
        "gas": "0x500000",
        "data": "${bytecode}"
    }],
    "id": 1
}
JSONEOF
)

    local result
    result=$(eth_rpc "$payload")

    local tx_hash
    tx_hash=$(echo "$result" | jq -r '.result // empty')

    if [ -z "$tx_hash" ]; then
        local err_msg
        err_msg=$(echo "$result" | jq -r '.error.message // "unknown error"')
        error "Contract deployment failed: $err_msg" >&2
        return 1
    fi

    # Get receipt for contract address
    sleep 0.5
    local receipt_payload
    receipt_payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_getTransactionReceipt",
    "params": ["${tx_hash}"],
    "id": 1
}
JSONEOF
)

    local receipt
    receipt=$(eth_rpc "$receipt_payload")

    local contract_address
    contract_address=$(echo "$receipt" | jq -r '.result.contractAddress // empty')

    if [ -z "$contract_address" ]; then
        error "No contract address in deployment receipt" >&2
        return 1
    fi

    local gas_hex
    gas_hex=$(echo "$receipt" | jq -r '.result.gasUsed')
    local gas_dec
    gas_dec=$(printf "%d" "$gas_hex")

    echo "   Deployed. Gas used: ${gas_dec}" >&2
    echo "$contract_address"
}

# ── ABI encoding ─────────────────────────────────────────────

# Function selectors (keccak256 of signature, first 4 bytes)
SEL_CREATE_CAMPAIGN="b750f18b"       # createCampaign(bytes32,uint256,uint256,address[])
SEL_DONATE="09a39425"                # donate(uint256,bytes32)
SEL_ALLOCATE="dc5ec2d1"              # allocate(uint256,uint256,bytes32,bytes32)
SEL_APPROVE_ALLOCATION="c7f10add"    # approveAllocation(uint256,uint256)
SEL_DISBURSE="49e706cf"              # disburse(uint256,address,uint256,uint256,bytes32)
SEL_FINALIZE="6b5ca27d"              # finalizeCampaign(uint256)
SEL_REFUND="278ecde1"                # refund(uint256)
SEL_GET_CAMPAIGN="5598f8cc"          # getCampaign(uint256)
SEL_GET_DONATIONS="596d9ce2"         # getDonations(uint256)
SEL_GET_ALLOCATIONS="514b0a21"       # getAllocations(uint256)
SEL_GET_DISBURSEMENTS="5da78205"     # getDisbursements(uint256)
SEL_GET_BALANCE="eb044b97"           # getCampaignBalance(uint256)

# Strip 0x prefix from a hex string.
strip_0x() {
    echo "${1#0x}"
}

# Pad a hex value to 32 bytes (64 hex chars), left-padded with zeros.
pad32() {
    printf "%064s" "$1" | tr ' ' '0'
}

# Encode a decimal number as a zero-padded 32-byte hex string.
# Uses python3 to handle values that overflow bash's 64-bit integers
# (e.g. 100 ETH in wei = 10^20, which exceeds 2^63).
# Usage: encoded=$(uint256 12345)
uint256() {
    local hex
    hex=$(python3 -c "print(format(int('$1'), 'x'))")
    pad32 "$hex"
}

# Encode an address as a 32-byte value (left-padded with zeros).
# Usage: encoded=$(encode_address "0xAbC...")
encode_address() {
    local addr
    addr=$(strip_0x "$1")
    addr=$(echo "$addr" | tr '[:upper:]' '[:lower:]')
    pad32 "$addr"
}

# Compute SHA-256 hash of a string, return as 0x-prefixed bytes32.
sha256_hash() {
    local input="$1"
    local hash
    hash=$(printf '%s' "$input" | sha256sum | cut -d' ' -f1)
    echo "0x${hash}"
}

# Convert wei (decimal string) to 0x-prefixed hex for tx value field.
# Uses python3 to avoid overflow on large wei values.
wei_to_hex() {
    python3 -c "print('0x' + format(int('$1'), 'x'))"
}

# ── ABI decoding ─────────────────────────────────────────────

# Decode a uint256 from a 64-char hex chunk. Returns decimal string.
decode_uint256() {
    local hex_chunk="$1"
    local trimmed
    trimmed=$(echo "$hex_chunk" | sed 's/^0*//')
    if [ -z "$trimmed" ]; then
        echo "0"
    else
        printf "%d" "0x${trimmed}"
    fi
}

# Decode an address from a 64-char hex chunk.
decode_address() {
    local hex_chunk="$1"
    echo "0x${hex_chunk:24:40}"
}

# Decode a bool from a 64-char hex chunk.
decode_bool() {
    local val
    val=$(decode_uint256 "$1")
    if [ "$val" = "1" ]; then
        echo "true"
    else
        echo "false"
    fi
}

# Convert wei (decimal) to ETH with 4 decimal places.
wei_to_eth() {
    echo "$1" | awk '{ printf "%.4f", $1 / 1000000000000000000 }'
}

# ── Hardhat time manipulation ────────────────────────────────

# Advance the Hardhat node's time by N seconds.
evm_increase_time() {
    local seconds="$1"
    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "evm_increaseTime",
    "params": [${seconds}],
    "id": 1
}
JSONEOF
)
    eth_rpc "$payload" > /dev/null
}

# Mine a single block (needed after evm_increaseTime to apply it).
evm_mine() {
    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "evm_mine",
    "params": [],
    "id": 1
}
JSONEOF
)
    eth_rpc "$payload" > /dev/null
}

# Get the current block timestamp (decimal).
get_block_timestamp() {
    local payload
    payload=$(cat <<JSONEOF
{
    "jsonrpc": "2.0",
    "method": "eth_getBlockByNumber",
    "params": ["latest", false],
    "id": 1
}
JSONEOF
)
    local result
    result=$(eth_rpc "$payload")
    local ts_hex
    ts_hex=$(echo "$result" | jq -r '.result.timestamp')
    printf "%d" "$ts_hex"
}
