#!/usr/bin/env bash
#
# run_demo.sh -- End-to-end demonstration of the DonationTracker contract.
#
# Runs two scenarios against a local Hardhat node:
#   1. Clean Water Initiative: full campaign lifecycle
#   2. Failed Campaign: refund after missed goal and expired deadline
#
# Prerequisites:
#   - Ethereum Local Testing Starter Pack running (./eth.sh start)
#   - bash, curl, jq
#   - .env file configured (copy from .env.example)
#
# Usage:
#   cp .env.example .env
#   ./run_demo.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEMO_DIR="${SCRIPT_DIR}/demo"
CONTRACT_DIR="${SCRIPT_DIR}/contracts"

# Load environment
if [ -f "${SCRIPT_DIR}/.env" ]; then
    set -a
    source "${SCRIPT_DIR}/.env"
    set +a
fi

# Source shared helpers
source "${DEMO_DIR}/lib.sh"

ETH_STARTER_PACK_DIR="${ETH_STARTER_PACK_DIR:-${SCRIPT_DIR}/../Ethereum-Local-Testing-Starter-Pack}"

if [ ! -f "${ETH_STARTER_PACK_DIR}/eth.sh" ]; then
    error "Starter pack not found at ${ETH_STARTER_PACK_DIR}"
    error "Set ETH_STARTER_PACK_DIR in .env to the correct path."
    exit 1
fi

DATA_FILE="${DEMO_DIR}/sample_data.json"

# ============================================================================
# Step 0: Create accounts, compile, and deploy
# ============================================================================

section "Setup: Creating Accounts"

step "Creating funded accounts via starter pack..."

CHARITY=$(create_funded_account "charity" 100)
info "Charity:" "$CHARITY"

DONOR1=$(create_funded_account "donor1" 100)
info "Donor 1:" "$DONOR1"

DONOR2=$(create_funded_account "donor2" 100)
info "Donor 2:" "$DONOR2"

DONOR3=$(create_funded_account "donor3" 100)
info "Donor 3:" "$DONOR3"

RECIP1=$(create_funded_account "recipient1" 0)
info "Recipient 1:" "$RECIP1"

RECIP2=$(create_funded_account "recipient2" 0)
info "Recipient 2:" "$RECIP2"

REV1=$(create_funded_account "reviewer1" 10)
info "Reviewer 1:" "$REV1"

REV2=$(create_funded_account "reviewer2" 10)
info "Reviewer 2:" "$REV2"

REV3=$(create_funded_account "reviewer3" 10)
info "Reviewer 3:" "$REV3"

# Set EVM_ACCOUNT for lib.sh functions (deploy, send_tx default sender)
EVM_ACCOUNT="$CHARITY"
echo ""

section "Setup: Compiling and Deploying Contract"

step "Compiling DonationTracker.sol via starter pack hardhat container..."

DOCKER_CONTRACT_DIR=$(echo "$CONTRACT_DIR" | sed -E 's|^/([a-zA-Z])/|\U\1:/|')
DOCKER_COMPOSE_FILE=$(echo "${ETH_STARTER_PACK_DIR}/compose.yml" | sed -E 's|^/([a-zA-Z])/|\U\1:/|')

set +e
EVM_BYTECODE=$(MSYS_NO_PATHCONV=1 docker compose -f "${DOCKER_COMPOSE_FILE}" run --rm \
    -v "${DOCKER_CONTRACT_DIR}:/tmp/contract" \
    hardhat sh -c '
        npm install --no-save solc@0.8.28 >/dev/null 2>&1 &&
        node -e "
            const solc = require(\"solc\");
            const fs = require(\"fs\");
            const source = fs.readFileSync(\"/tmp/contract/DonationTracker.sol\", \"utf8\");
            const input = JSON.stringify({
                language: \"Solidity\",
                sources: { \"DonationTracker.sol\": { content: source } },
                settings: { outputSelection: { \"*\": { \"*\": [\"evm.bytecode.object\"] } } }
            });
            const output = JSON.parse(solc.compile(input));
            if (output.errors) {
                const errs = output.errors.filter(e => e.severity === \"error\");
                if (errs.length > 0) {
                    console.error(JSON.stringify(errs, null, 2));
                    process.exit(1);
                }
            }
            const bytecode = output.contracts[\"DonationTracker.sol\"][\"DonationTracker\"].evm.bytecode.object;
            process.stdout.write(bytecode);
        "
    ')
COMPILE_EXIT=$?
set -e

if [ $COMPILE_EXIT -ne 0 ] || [ -z "$EVM_BYTECODE" ]; then
    error "Failed to compile DonationTracker.sol (exit code ${COMPILE_EXIT})"
    error "Make sure the Ethereum Local Testing Starter Pack is available"
    error "and ETH_STARTER_PACK_DIR is set correctly in .env"
    exit 1
fi

# Strip any control characters or whitespace injected by Docker
EVM_BYTECODE=$(echo "$EVM_BYTECODE" | tr -d '[:cntrl:][:space:]')
echo ""

step "Deploying DonationTracker..."
set +e
CONTRACT=$(eth_deploy "0x${EVM_BYTECODE}")
DEPLOY_EXIT=$?
set -e

if [ $DEPLOY_EXIT -ne 0 ] || [ -z "$CONTRACT" ]; then
    error "Contract deployment failed (exit code ${DEPLOY_EXIT})"
    error "Check that the Ethereum network is running at ${EVM_RPC_URL}"
    exit 1
fi
info "Contract:" "$CONTRACT"
echo ""

# ============================================================================
# Pre-compute hashes from sample data
# ============================================================================

# Campaign description
CAMPAIGN_DESC=$(jq -r '.scenarios.clean_water.description' "$DATA_FILE")
DESC_HASH=$(sha256_hash "$CAMPAIGN_DESC")

# Goal and deadline
GOAL_WEI=$(jq -r '.scenarios.clean_water.goal_wei' "$DATA_FILE")
GOAL_ETH=$(jq -r '.scenarios.clean_water.goal_eth' "$DATA_FILE")
CURRENT_TS=$(get_block_timestamp)
DEADLINE_OFFSET=$(jq -r '.scenarios.clean_water.deadline_offset_seconds' "$DATA_FILE")
DEADLINE=$(( CURRENT_TS + DEADLINE_OFFSET ))

# Donor message hash
DONOR1_MSG=$(jq -r '.scenarios.clean_water.donations[0].message' "$DATA_FILE")
DONOR1_MSG_HASH=$(sha256_hash "$DONOR1_MSG")

# Allocation hashes
ALLOC1_PURPOSE=$(jq -r '.scenarios.clean_water.allocations[0].purpose' "$DATA_FILE")
ALLOC1_EVIDENCE=$(jq -r '.scenarios.clean_water.allocations[0].evidence' "$DATA_FILE")
ALLOC1_PURPOSE_HASH=$(sha256_hash "$ALLOC1_PURPOSE")
ALLOC1_EVIDENCE_HASH=$(sha256_hash "$ALLOC1_EVIDENCE")
ALLOC1_ETH=$(jq -r '.scenarios.clean_water.allocations[0].amount_eth' "$DATA_FILE")
ALLOC1_WEI=$(jq -r '.scenarios.clean_water.allocations[0].amount_wei' "$DATA_FILE")
ALLOC1_LABEL=$(jq -r '.scenarios.clean_water.allocations[0].label' "$DATA_FILE")

ALLOC2_PURPOSE=$(jq -r '.scenarios.clean_water.allocations[1].purpose' "$DATA_FILE")
ALLOC2_EVIDENCE=$(jq -r '.scenarios.clean_water.allocations[1].evidence' "$DATA_FILE")
ALLOC2_PURPOSE_HASH=$(sha256_hash "$ALLOC2_PURPOSE")
ALLOC2_EVIDENCE_HASH=$(sha256_hash "$ALLOC2_EVIDENCE")
ALLOC2_ETH=$(jq -r '.scenarios.clean_water.allocations[1].amount_eth' "$DATA_FILE")
ALLOC2_WEI=$(jq -r '.scenarios.clean_water.allocations[1].amount_wei' "$DATA_FILE")
ALLOC2_LABEL=$(jq -r '.scenarios.clean_water.allocations[1].label' "$DATA_FILE")

# Disbursement hashes
DISB1_EVIDENCE=$(jq -r '.scenarios.clean_water.disbursements[0].evidence' "$DATA_FILE")
DISB1_EVIDENCE_HASH=$(sha256_hash "$DISB1_EVIDENCE")
DISB1_ETH=$(jq -r '.scenarios.clean_water.disbursements[0].amount_eth' "$DATA_FILE")
DISB1_WEI=$(jq -r '.scenarios.clean_water.disbursements[0].amount_wei' "$DATA_FILE")
DISB1_LABEL=$(jq -r '.scenarios.clean_water.disbursements[0].label' "$DATA_FILE")

DISB2_EVIDENCE=$(jq -r '.scenarios.clean_water.disbursements[1].evidence' "$DATA_FILE")
DISB2_EVIDENCE_HASH=$(sha256_hash "$DISB2_EVIDENCE")
DISB2_ETH=$(jq -r '.scenarios.clean_water.disbursements[1].amount_eth' "$DATA_FILE")
DISB2_WEI=$(jq -r '.scenarios.clean_water.disbursements[1].amount_wei' "$DATA_FILE")
DISB2_LABEL=$(jq -r '.scenarios.clean_water.disbursements[1].label' "$DATA_FILE")

# Zero hash for empty message
ZERO_HASH="0x0000000000000000000000000000000000000000000000000000000000000000"

# ============================================================================
# Scenario 1: Clean Water Initiative
# ============================================================================

section "Scenario 1: Clean Water Initiative"

# -- Step 1: Create campaign --
step "Step 1: Creating campaign..."
info "Description:" "\"${CAMPAIGN_DESC}\""
info "Description hash:" "${DESC_HASH}"
info "Goal:" "${GOAL_ETH} ETH"
info "Deadline:" "${DEADLINE} ($(( DEADLINE_OFFSET / 86400 )) days from now)"
echo ""

CALLDATA="0x${SEL_CREATE_CAMPAIGN}$(strip_0x "$DESC_HASH")$(uint256 "$GOAL_WEI")$(uint256 "$DEADLINE")$(uint256 128)$(uint256 3)$(encode_address "$REV1")$(encode_address "$REV2")$(encode_address "$REV3")"
TX=$(eth_send_tx "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")

info "Campaign ID:" "0"
success "Created. Gas used: ${GAS}"
echo ""

# -- Step 2: Donor 1 --
step "Step 2: Donor 1 contributes 2.0 ETH..."
info "Donor:" "${DONOR1}"
info "Amount:" "2.0 ETH"
info "Message:" "\"${DONOR1_MSG}\""
info "Message hash:" "${DONOR1_MSG_HASH}"
echo ""

CALLDATA="0x${SEL_DONATE}$(uint256 0)$(strip_0x "$DONOR1_MSG_HASH")"
TX=$(eth_send_tx_from "$DONOR1" "$CONTRACT" "$CALLDATA" "$(wei_to_hex 2000000000000000000)")
GAS=$(eth_get_receipt "$TX")
success "Donated. Gas used: ${GAS}"
echo ""

# -- Step 3: Donor 2 --
step "Step 3: Donor 2 contributes 1.5 ETH..."
info "Donor:" "${DONOR2}"
info "Amount:" "1.5 ETH"
echo ""

CALLDATA="0x${SEL_DONATE}$(uint256 0)$(strip_0x "$ZERO_HASH")"
TX=$(eth_send_tx_from "$DONOR2" "$CONTRACT" "$CALLDATA" "$(wei_to_hex 1500000000000000000)")
GAS=$(eth_get_receipt "$TX")
success "Donated. Gas used: ${GAS}"
echo ""

# -- Step 4: Donor 3 --
step "Step 4: Donor 3 contributes 2.0 ETH..."
info "Donor:" "${DONOR3}"
info "Amount:" "2.0 ETH"
echo ""

CALLDATA="0x${SEL_DONATE}$(uint256 0)$(strip_0x "$ZERO_HASH")"
TX=$(eth_send_tx_from "$DONOR3" "$CONTRACT" "$CALLDATA" "$(wei_to_hex 2000000000000000000)")
GAS=$(eth_get_receipt "$TX")
success "Donated. Gas used: ${GAS}"
echo ""

# -- Step 5: Query campaign --
step "Step 5: Query campaign status..."

RESULT=$(eth_call "$CONTRACT" "0x${SEL_GET_CAMPAIGN}$(uint256 0)")
RAW=$(strip_0x "$RESULT")

CREATOR=$(decode_address "${RAW:0:64}")
RET_GOAL=$(decode_uint256 "${RAW:128:64}")
RET_DEADLINE=$(decode_uint256 "${RAW:192:64}")
RET_DONATED=$(decode_uint256 "${RAW:256:64}")
RET_ALLOCATED=$(decode_uint256 "${RAW:320:64}")
RET_DISBURSED=$(decode_uint256 "${RAW:384:64}")
RET_REFUNDED=$(decode_uint256 "${RAW:448:64}")
RET_STATUS=$(decode_uint256 "${RAW:512:64}")

STATUS_LABEL="Active"
if [ "$RET_STATUS" = "1" ]; then STATUS_LABEL="Finalized"; fi

BAL_RESULT=$(eth_call "$CONTRACT" "0x${SEL_GET_BALANCE}$(uint256 0)")
BALANCE=$(decode_uint256 "$(strip_0x "$BAL_RESULT")")

info "Campaign ID:" "0"
info "Creator:" "${CREATOR}"
info "Goal:" "$(wei_to_eth "$RET_GOAL") ETH"
info "Total donated:" "$(wei_to_eth "$RET_DONATED") ETH"
info "Total allocated:" "$(wei_to_eth "$RET_ALLOCATED") ETH"
info "Total disbursed:" "$(wei_to_eth "$RET_DISBURSED") ETH"
info "Status:" "${STATUS_LABEL}"
info "Balance held:" "$(wei_to_eth "$BALANCE") ETH"
echo ""

# -- Step 6: Allocate to water purification equipment --
step "Step 6: Allocate ${ALLOC1_ETH} ETH to ${ALLOC1_LABEL}..."
info "Purpose:" "\"${ALLOC1_PURPOSE}\""
info "Purpose hash:" "${ALLOC1_PURPOSE_HASH}"
info "Evidence:" "${ALLOC1_EVIDENCE}"
info "Evidence hash:" "${ALLOC1_EVIDENCE_HASH}"
echo ""

CALLDATA="0x${SEL_ALLOCATE}$(uint256 0)$(uint256 "$ALLOC1_WEI")$(strip_0x "$ALLOC1_PURPOSE_HASH")$(strip_0x "$ALLOC1_EVIDENCE_HASH")"
TX=$(eth_send_tx "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Allocated. Gas used: ${GAS}"
echo ""

# -- Step 7: Allocate to distribution logistics --
step "Step 7: Allocate ${ALLOC2_ETH} ETH to ${ALLOC2_LABEL}..."
info "Purpose:" "\"${ALLOC2_PURPOSE}\""
info "Purpose hash:" "${ALLOC2_PURPOSE_HASH}"
info "Evidence:" "${ALLOC2_EVIDENCE}"
info "Evidence hash:" "${ALLOC2_EVIDENCE_HASH}"
echo ""

CALLDATA="0x${SEL_ALLOCATE}$(uint256 0)$(uint256 "$ALLOC2_WEI")$(strip_0x "$ALLOC2_PURPOSE_HASH")$(strip_0x "$ALLOC2_EVIDENCE_HASH")"
TX=$(eth_send_tx "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Allocated. Gas used: ${GAS}"
echo ""

# -- Step 8: Query allocations --
step "Step 8: Query allocations..."
ALLOC_RESULT=$(eth_call "$CONTRACT" "0x${SEL_GET_ALLOCATIONS}$(uint256 0)")
info "Allocations:" "retrieved ($(( (${#ALLOC_RESULT} - 2) / 2 )) bytes of ABI data)"
echo ""

# -- Verify approval gate (disbursement requires 2 of 3 reviewer approvals) --
try_disburse_expect_revert() {
    local label="$1"
    local calldata="$2"
    local err_out
    local rc

    info "Attempt:" "Disburse allocation 0 (${label})..."
    set +e
    err_out=$(eth_send_tx "$CONTRACT" "$calldata" 2>&1 >/dev/null)
    rc=$?
    set -e

    if [ $rc -eq 0 ]; then
        error "Expected transaction to revert (${label}), but it succeeded!"
        exit 1
    fi
    info "Revert:" "$(echo "$err_out" | sed 's/.*eth_sendTransaction failed: //')"
    success "Reverted as expected (${label})."
}

step "Verifying approval gate on allocation 0..."
DISB_TEST_CALLDATA="0x${SEL_DISBURSE}$(uint256 0)$(encode_address "$RECIP1")$(uint256 "$DISB1_WEI")$(uint256 0)$(strip_0x "$DISB1_EVIDENCE_HASH")"

try_disburse_expect_revert "0 of 2 approvals" "$DISB_TEST_CALLDATA"
echo ""

CALLDATA="0x${SEL_APPROVE_ALLOCATION}$(uint256 0)$(uint256 0)"
TX=$(eth_send_tx_from "$REV1" "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Allocation 0 approved by Reviewer 1 (1/2 approvals). Gas used: ${GAS}"

try_disburse_expect_revert "1 of 2 approvals" "$DISB_TEST_CALLDATA"
echo ""

# -- Reviewer approvals (2 of 3 required per allocation) --
step "Completing reviewer approvals (2 of 3 reviewers)..."
CALLDATA="0x${SEL_APPROVE_ALLOCATION}$(uint256 0)$(uint256 0)"
TX=$(eth_send_tx_from "$REV2" "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Allocation 0 approved by Reviewer 2. Gas used: ${GAS}"

CALLDATA="0x${SEL_APPROVE_ALLOCATION}$(uint256 0)$(uint256 1)"
TX=$(eth_send_tx_from "$REV1" "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Allocation 1 approved by Reviewer 1. Gas used: ${GAS}"

TX=$(eth_send_tx_from "$REV2" "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Allocation 1 approved by Reviewer 2. Gas used: ${GAS}"
echo ""

# -- Step 9: Disburse to WaterTech Supplies --
step "Step 9: Disburse ${DISB1_ETH} ETH to ${DISB1_LABEL}..."
info "Recipient:" "${RECIP1}"
info "Amount:" "${DISB1_ETH} ETH"
info "Allocation:" "0 (${ALLOC1_LABEL})"
info "Evidence:" "${DISB1_EVIDENCE}"
info "Evidence hash:" "${DISB1_EVIDENCE_HASH}"
echo ""

CALLDATA="0x${SEL_DISBURSE}$(uint256 0)$(encode_address "$RECIP1")$(uint256 "$DISB1_WEI")$(uint256 0)$(strip_0x "$DISB1_EVIDENCE_HASH")"
TX=$(eth_send_tx "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Disbursed. Gas used: ${GAS}"
echo ""

# -- Step 10: Disburse to Regional Transport --
step "Step 10: Disburse ${DISB2_ETH} ETH to ${DISB2_LABEL}..."
info "Recipient:" "${RECIP2}"
info "Amount:" "${DISB2_ETH} ETH"
info "Allocation:" "1 (${ALLOC2_LABEL})"
info "Evidence:" "${DISB2_EVIDENCE}"
info "Evidence hash:" "${DISB2_EVIDENCE_HASH}"
echo ""

CALLDATA="0x${SEL_DISBURSE}$(uint256 0)$(encode_address "$RECIP2")$(uint256 "$DISB2_WEI")$(uint256 1)$(strip_0x "$DISB2_EVIDENCE_HASH")"
TX=$(eth_send_tx "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Disbursed. Gas used: ${GAS}"
echo ""

# -- Step 11: Finalize --
step "Step 11: Finalize campaign..."

TX=$(eth_send_tx "$CONTRACT" "0x${SEL_FINALIZE}$(uint256 0)")
GAS=$(eth_get_receipt "$TX")
success "Finalized. Gas used: ${GAS}"
echo ""

# -- Step 12: Full audit trail --
step "Step 12: Full audit trail query..."

RESULT=$(eth_call "$CONTRACT" "0x${SEL_GET_CAMPAIGN}$(uint256 0)")
RAW=$(strip_0x "$RESULT")
RET_DONATED=$(decode_uint256 "${RAW:256:64}")
RET_ALLOCATED=$(decode_uint256 "${RAW:320:64}")
RET_DISBURSED=$(decode_uint256 "${RAW:384:64}")
RET_REFUNDED=$(decode_uint256 "${RAW:448:64}")
RET_STATUS=$(decode_uint256 "${RAW:512:64}")

STATUS_LABEL="Active"
if [ "$RET_STATUS" = "1" ]; then STATUS_LABEL="Finalized"; fi

BAL_RESULT=$(eth_call "$CONTRACT" "0x${SEL_GET_BALANCE}$(uint256 0)")
BALANCE=$(decode_uint256 "$(strip_0x "$BAL_RESULT")")

info "Campaign ID:" "0"
info "Creator:" "${CHARITY}"
info "Goal:" "${GOAL_ETH} ETH"
info "Total donated:" "$(wei_to_eth "$RET_DONATED") ETH"
info "Total allocated:" "$(wei_to_eth "$RET_ALLOCATED") ETH"
info "Total disbursed:" "$(wei_to_eth "$RET_DISBURSED") ETH"
info "Remaining balance:" "$(wei_to_eth "$BALANCE") ETH (unallocated surplus)"
info "Status:" "${STATUS_LABEL}"
echo ""
echo "   Flow summary:"
echo "     Donated:    $(wei_to_eth "$RET_DONATED") ETH (3 donors)"
echo "     Allocated:  $(wei_to_eth "$RET_ALLOCATED") ETH (2 purposes)"
echo "     Disbursed:  $(wei_to_eth "$RET_DISBURSED") ETH (2 recipients)"
echo "     Remaining:  $(wei_to_eth "$BALANCE") ETH (held in contract)"

section "Scenario 1: COMPLETE"

# ============================================================================
# Scenario 2: Failed Campaign with Refund
# ============================================================================

section "Scenario 2: Failed Campaign (Refund)"

# Campaign 2: high goal, short deadline
CAMP2_DESC=$(jq -r '.scenarios.failed_campaign.description' "$DATA_FILE")
CAMP2_DESC_HASH=$(sha256_hash "$CAMP2_DESC")
CAMP2_GOAL_WEI=$(jq -r '.scenarios.failed_campaign.goal_wei' "$DATA_FILE")
CAMP2_GOAL_ETH=$(jq -r '.scenarios.failed_campaign.goal_eth' "$DATA_FILE")
CAMP2_DEADLINE_OFFSET=$(jq -r '.scenarios.failed_campaign.deadline_offset_seconds' "$DATA_FILE")
CAMP2_TS=$(get_block_timestamp)
CAMP2_DEADLINE=$(( CAMP2_TS + CAMP2_DEADLINE_OFFSET ))

# -- Step 1: Create --
step "Step 1: Creating campaign with high goal..."
info "Description:" "\"${CAMP2_DESC}\""
info "Goal:" "${CAMP2_GOAL_ETH} ETH"
info "Deadline:" "${CAMP2_DEADLINE} (short deadline for demo)"
info "Campaign ID:" "1"
echo ""

CALLDATA="0x${SEL_CREATE_CAMPAIGN}$(strip_0x "$CAMP2_DESC_HASH")$(uint256 "$CAMP2_GOAL_WEI")$(uint256 "$CAMP2_DEADLINE")$(uint256 128)$(uint256 0)"
TX=$(eth_send_tx "$CONTRACT" "$CALLDATA")
GAS=$(eth_get_receipt "$TX")
success "Created. Gas used: ${GAS}"
echo ""

# -- Step 2: Donor contributes --
CAMP2_AMOUNT_WEI=$(jq -r '.scenarios.failed_campaign.donations[0].amount_wei' "$DATA_FILE")
CAMP2_AMOUNT_ETH=$(jq -r '.scenarios.failed_campaign.donations[0].amount_eth' "$DATA_FILE")

step "Step 2: Donor 1 contributes ${CAMP2_AMOUNT_ETH} ETH..."
info "Donor:" "${DONOR1}"
info "Amount:" "${CAMP2_AMOUNT_ETH} ETH"
echo ""

CALLDATA="0x${SEL_DONATE}$(uint256 1)$(strip_0x "$ZERO_HASH")"
TX=$(eth_send_tx_from "$DONOR1" "$CONTRACT" "$CALLDATA" "$(wei_to_hex "$CAMP2_AMOUNT_WEI")")
GAS=$(eth_get_receipt "$TX")
success "Donated. Gas used: ${GAS}"
echo ""

# -- Step 3: Advance time --
step "Step 3: Advance time past deadline..."
ADVANCE_SECS=$(( CAMP2_DEADLINE_OFFSET + 60 ))
info "Using evm_increaseTime to advance ${ADVANCE_SECS} seconds..."

evm_increase_time "$ADVANCE_SECS"
evm_mine

NEW_TS=$(get_block_timestamp)
info "Mining a block with evm_mine..."
success "Time advanced. Block timestamp is now ${NEW_TS} (past deadline ${CAMP2_DEADLINE})."
echo ""

# -- Step 4: Refund --
step "Step 4: Attempt refund (goal not met, deadline passed)..."
info "Donor:" "${DONOR1}"
info "Refund amount:" "${CAMP2_AMOUNT_ETH} ETH"
echo ""

TX=$(eth_send_tx_from "$DONOR1" "$CONTRACT" "0x${SEL_REFUND}$(uint256 1)")
GAS=$(eth_get_receipt "$TX")
success "Refunded. Gas used: ${GAS}"
echo ""

# -- Step 5: Verify --
step "Step 5: Verify campaign balance..."

BAL_RESULT=$(eth_call "$CONTRACT" "0x${SEL_GET_BALANCE}$(uint256 1)")
BALANCE=$(decode_uint256 "$(strip_0x "$BAL_RESULT")")

info "Campaign balance:" "$(wei_to_eth "$BALANCE") ETH"
success "Donor successfully refunded."

section "Scenario 2: COMPLETE (Refund successful)"

# ============================================================================
# Summary
# ============================================================================

section "Summary"

echo "Scenario 1 (Clean Water Initiative):"
echo "  Campaign created, funded by 3 donors (5.5 ETH total)"
echo "  Allocated to 2 purposes (5.0 ETH)"
echo "  Disbursed to 2 recipients (5.0 ETH)"
echo "  Full audit trail queryable at zero gas cost"
echo ""
echo "Scenario 2 (Failed Campaign):"
echo "  Campaign created with unmet goal"
echo "  Time advanced past deadline"
echo "  Donor successfully refunded"
