// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title DonationTracker
/// @notice Transparent on-chain ledger for the full lifecycle of charitable
///         campaign funds: donation, allocation, and disbursement.
///         Funds are held in escrow until explicitly disbursed by the
///         campaign creator, and every operation is publicly queryable.
contract DonationTracker {

    // -- Campaign status -----------------------------------------------------

    enum CampaignStatus {
        Active,     // 0 - accepting donations
        Finalized   // 1 - closed to new donations (allocation/disbursement may continue)
    }

    // -- Data structures -----------------------------------------------------

    struct Campaign {
        address creator;           // charity address that controls the campaign
        bytes32 descriptionHash;   // SHA-256 hash of off-chain campaign details
        uint256 goalAmount;        // funding target in wei
        uint256 deadline;          // unix timestamp after which donations close and refunds open
        uint256 totalDonated;      // running total of all donations (monotonically increasing)
        uint256 totalAllocated;    // running total of all allocations
        uint256 totalDisbursed;    // running total of all disbursements
        uint256 totalRefunded;     // running total of all refunds
        CampaignStatus status;
        bool exists;               // guard against default-value reads
    }

    struct Donation {
        address donor;
        uint256 amount;
        uint256 timestamp;
        bytes32 messageHash;       // optional hash of off-chain donor message
    }

    struct Allocation {
        uint256 amount;
        bytes32 purposeHash;       // hash of off-chain purpose description
        bytes32 evidenceHash;      // hash of supporting documentation
        uint256 timestamp;
    }

    struct Disbursement {
        address recipient;
        uint256 amount;
        uint256 allocationIndex;   // which allocation this fulfills (claim, not constraint)
        bytes32 evidenceHash;      // hash of proof-of-delivery documentation
        uint256 timestamp;
    }

    // -- Storage -------------------------------------------------------------

    uint256 private nextCampaignId;

    mapping(uint256 => Campaign) private campaigns;
    mapping(uint256 => Donation[]) private donations;
    mapping(uint256 => Allocation[]) private allocations;
    mapping(uint256 => Disbursement[]) private disbursements;

    // Track each donor's contribution per campaign for refund calculation
    mapping(uint256 => mapping(address => uint256)) private donorContributions;
    // Track whether a donor has already claimed a refund
    mapping(uint256 => mapping(address => bool)) private refundClaimed;
    // Track approved reviewers per campaign and their allocation approvals
    mapping(uint256 => mapping(address => bool)) private approvedReviewers;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) private allocationApprovals;
    mapping(uint256 => mapping(uint256 => uint256)) private allocationApprovalCount;

    // -- Events --------------------------------------------------------------

    event CampaignCreated(
        uint256 indexed campaignId,
        address indexed creator,
        bytes32 descriptionHash,
        uint256 goalAmount,
        uint256 deadline
    );

    event DonationReceived(
        uint256 indexed campaignId,
        address indexed donor,
        uint256 amount,
        bytes32 messageHash,
        uint256 timestamp
    );

    event FundsAllocated(
        uint256 indexed campaignId,
        uint256 amount,
        bytes32 purposeHash,
        bytes32 evidenceHash,
        uint256 timestamp
    );

    event FundsDisbursed(
        uint256 indexed campaignId,
        address indexed recipient,
        uint256 amount,
        uint256 allocationIndex,
        bytes32 evidenceHash,
        uint256 timestamp
    );

    event CampaignFinalized(
        uint256 indexed campaignId,
        uint256 timestamp
    );

    event DonationRefunded(
        uint256 indexed campaignId,
        address indexed donor,
        uint256 amount,
        uint256 timestamp
    );

    event AllocationApproved(
        uint256 indexed campaignId,
        uint256 indexed allocationIndex,
        address indexed reviewer,
        uint256 timestamp
    );

    // -- Custom errors -------------------------------------------------------

    error CampaignNotFound(uint256 campaignId);
    error CampaignNotActive(uint256 campaignId);
    error CampaignAlreadyFinalized(uint256 campaignId);
    error DonationWindowClosed(uint256 campaignId);
    error NotCampaignCreator(uint256 campaignId);
    error DeadlineInPast();
    error GoalMustBePositive();
    error DonationMustBePositive();
    error AllocationExceedsDonated(uint256 requested, uint256 available);
    error DisbursementExceedsAllocated(uint256 requested, uint256 available);
    error InvalidAllocationIndex(uint256 index, uint256 length);
    error InvalidRecipient();
    error RefundNotAvailable(uint256 campaignId);
    error NothingToRefund(uint256 campaignId, address donor);
    error RefundAlreadyClaimed(uint256 campaignId, address donor);
    error TransferFailed();
    error TooManyReviewers(uint256 count);
    error InvalidReviewer();
    error DuplicateReviewer(address reviewer);
    error NotApprovedReviewer(uint256 campaignId);
    error AllocationAlreadyApproved(uint256 campaignId, uint256 allocationIndex, address reviewer);
    error InsufficientApprovals(uint256 current, uint256 required);
    error GoalNotReachedBeforeDeadline(uint256 campaignId);

    // -- Campaign management -------------------------------------------------

    /// @notice Create a new fundraising campaign.
    /// @param descriptionHash SHA-256 hash of off-chain campaign details
    /// @param goalAmount Funding target in wei
    /// @param deadline Unix timestamp after which donations close and refunds open
    /// @param reviewers Approved reviewer addresses (maximum 3)
    /// @return campaignId The newly created campaign's identifier
    function createCampaign(
        bytes32 descriptionHash,
        uint256 goalAmount,
        uint256 deadline,
        address[] calldata reviewers
    ) external returns (uint256 campaignId) {
        if (goalAmount == 0) revert GoalMustBePositive();
        if (deadline <= block.timestamp) revert DeadlineInPast();
        if (reviewers.length > 3) revert TooManyReviewers(reviewers.length);

        campaignId = nextCampaignId++;

        for (uint256 i = 0; i < reviewers.length; i++) {
            address reviewer = reviewers[i];
            if (reviewer == address(0)) revert InvalidReviewer();
            if (approvedReviewers[campaignId][reviewer]) {
                revert DuplicateReviewer(reviewer);
            }
            approvedReviewers[campaignId][reviewer] = true;
        }

        campaigns[campaignId] = Campaign({
            creator: msg.sender,
            descriptionHash: descriptionHash,
            goalAmount: goalAmount,
            deadline: deadline,
            totalDonated: 0,
            totalAllocated: 0,
            totalDisbursed: 0,
            totalRefunded: 0,
            status: CampaignStatus.Active,
            exists: true
        });

        emit CampaignCreated(
            campaignId, msg.sender, descriptionHash, goalAmount, deadline
        );
    }

    /// @notice Donate ETH to an active campaign before its deadline.
    /// @param campaignId The campaign to donate to
    /// @param messageHash Optional hash of off-chain donor message (zero if none)
    function donate(
        uint256 campaignId,
        bytes32 messageHash
    ) external payable {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);
        if (c.status != CampaignStatus.Active) revert CampaignNotActive(campaignId);
        if (block.timestamp > c.deadline) revert DonationWindowClosed(campaignId);
        if (msg.value == 0) revert DonationMustBePositive();

        c.totalDonated += msg.value;
        donorContributions[campaignId][msg.sender] += msg.value;

        donations[campaignId].push(Donation({
            donor: msg.sender,
            amount: msg.value,
            timestamp: block.timestamp,
            messageHash: messageHash
        }));

        emit DonationReceived(
            campaignId, msg.sender, msg.value, messageHash, block.timestamp
        );
    }

    /// @notice Allocate campaign funds to a specific purpose.
    ///         Does not move funds -- declares intent with evidence.
    /// @param campaignId The campaign to allocate from
    /// @param amount Amount in wei to allocate
    /// @param purposeHash SHA-256 hash of off-chain purpose description
    /// @param evidenceHash SHA-256 hash of supporting documentation
    function allocate(
        uint256 campaignId,
        uint256 amount,
        bytes32 purposeHash,
        bytes32 evidenceHash
    ) external {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);
        if (msg.sender != c.creator) revert NotCampaignCreator(campaignId);

        // Available = donated minus already allocated, minus refunded
        uint256 available = c.totalDonated - c.totalAllocated - c.totalRefunded;
        if (amount > available) {
            revert AllocationExceedsDonated(amount, available);
        }

        c.totalAllocated += amount;

        allocations[campaignId].push(Allocation({
            amount: amount,
            purposeHash: purposeHash,
            evidenceHash: evidenceHash,
            timestamp: block.timestamp
        }));

        emit FundsAllocated(
            campaignId, amount, purposeHash, evidenceHash, block.timestamp
        );
    }

    /// @notice Approve an allocation as an approved campaign reviewer.
    /// @param campaignId The campaign containing the allocation
    /// @param allocationIndex Index of the allocation to approve
    function approveAllocation(
        uint256 campaignId,
        uint256 allocationIndex
    ) external {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);
        if (!approvedReviewers[campaignId][msg.sender]) {
            revert NotApprovedReviewer(campaignId);
        }
        if (allocationIndex >= allocations[campaignId].length) {
            revert InvalidAllocationIndex(
                allocationIndex, allocations[campaignId].length
            );
        }
        if (allocationApprovals[campaignId][allocationIndex][msg.sender]) {
            revert AllocationAlreadyApproved(
                campaignId, allocationIndex, msg.sender
            );
        }

        allocationApprovals[campaignId][allocationIndex][msg.sender] = true;
        allocationApprovalCount[campaignId][allocationIndex] += 1;

        emit AllocationApproved(
            campaignId, allocationIndex, msg.sender, block.timestamp
        );
    }

    /// @notice Disburse allocated funds to a recipient.
    ///         Triggers the actual ETH transfer and records the disbursement.
    /// @param campaignId The campaign to disburse from
    /// @param recipient Address receiving the funds
    /// @param amount Amount in wei to disburse
    /// @param allocationIndex Which allocation this disbursement fulfills (claim, not constraint)
    /// @param evidenceHash SHA-256 hash of proof-of-delivery documentation
    function disburse(
        uint256 campaignId,
        address payable recipient,
        uint256 amount,
        uint256 allocationIndex,
        bytes32 evidenceHash
    ) external {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);
        if (msg.sender != c.creator) revert NotCampaignCreator(campaignId);
        if (recipient == address(0)) revert InvalidRecipient();

        if (allocationIndex >= allocations[campaignId].length) {
            revert InvalidAllocationIndex(
                allocationIndex, allocations[campaignId].length
            );
        }

        if (c.totalDonated < c.goalAmount && block.timestamp <= c.deadline) {
            revert GoalNotReachedBeforeDeadline(campaignId);
        }

        if (allocationApprovalCount[campaignId][allocationIndex] < 2) {
            revert InsufficientApprovals(
                allocationApprovalCount[campaignId][allocationIndex], 2
            );
        }

        // Cannot disburse more than what has been allocated minus prior disbursements
        uint256 available = c.totalAllocated - c.totalDisbursed;
        if (amount > available) {
            revert DisbursementExceedsAllocated(amount, available);
        }

        c.totalDisbursed += amount;

        disbursements[campaignId].push(Disbursement({
            recipient: recipient,
            amount: amount,
            allocationIndex: allocationIndex,
            evidenceHash: evidenceHash,
            timestamp: block.timestamp
        }));

        // Emit before external call (CEI pattern)
        emit FundsDisbursed(
            campaignId, recipient, amount, allocationIndex,
            evidenceHash, block.timestamp
        );

        // Transfer ETH to the recipient
        (bool success, ) = recipient.call{value: amount}("");
        if (!success) revert TransferFailed();
    }

    /// @notice Finalize a campaign, preventing further donations.
    ///         Allocation and disbursement may continue after finalization.
    /// @param campaignId The campaign to finalize
    function finalizeCampaign(uint256 campaignId) external {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);
        if (msg.sender != c.creator) revert NotCampaignCreator(campaignId);
        if (c.status == CampaignStatus.Finalized) {
            revert CampaignAlreadyFinalized(campaignId);
        }

        c.status = CampaignStatus.Finalized;

        emit CampaignFinalized(campaignId, block.timestamp);
    }

    /// @notice Reclaim a donation if the campaign missed its goal.
    ///         Available only after the deadline, and only if the goal was not met.
    /// @param campaignId The campaign to request a refund from
    function refund(uint256 campaignId) external {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);

        // Refund requires: deadline passed AND goal not met
        if (block.timestamp <= c.deadline || c.totalDonated >= c.goalAmount) {
            revert RefundNotAvailable(campaignId);
        }

        if (refundClaimed[campaignId][msg.sender]) {
            revert RefundAlreadyClaimed(campaignId, msg.sender);
        }

        uint256 contributed = donorContributions[campaignId][msg.sender];
        if (contributed == 0) {
            revert NothingToRefund(campaignId, msg.sender);
        }

        refundClaimed[campaignId][msg.sender] = true;
        c.totalRefunded += contributed;

        // Emit before external call (CEI pattern)
        emit DonationRefunded(
            campaignId, msg.sender, contributed, block.timestamp
        );

        (bool success, ) = msg.sender.call{value: contributed}("");
        if (!success) revert TransferFailed();
    }

    // -- Query functions (all view, zero gas when called off-chain) -----------

    /// @notice Get campaign details.
    function getCampaign(uint256 campaignId) external view returns (
        address creator,
        bytes32 descriptionHash,
        uint256 goalAmount,
        uint256 deadline,
        uint256 totalDonated,
        uint256 totalAllocated,
        uint256 totalDisbursed,
        uint256 totalRefunded,
        CampaignStatus status,
        bool exists
    ) {
        Campaign storage c = campaigns[campaignId];
        return (
            c.creator, c.descriptionHash, c.goalAmount, c.deadline,
            c.totalDonated, c.totalAllocated, c.totalDisbursed,
            c.totalRefunded, c.status, c.exists
        );
    }

    /// @notice Get all donations for a campaign.
    function getDonations(uint256 campaignId)
        external view returns (Donation[] memory)
    {
        return donations[campaignId];
    }

    /// @notice Get all allocations for a campaign.
    function getAllocations(uint256 campaignId)
        external view returns (Allocation[] memory)
    {
        return allocations[campaignId];
    }

    /// @notice Get all disbursements for a campaign.
    function getDisbursements(uint256 campaignId)
        external view returns (Disbursement[] memory)
    {
        return disbursements[campaignId];
    }

    /// @notice Get the ETH balance held in escrow for a specific campaign.
    ///         Computed as totalDonated - totalDisbursed - totalRefunded.
    function getCampaignBalance(uint256 campaignId)
        external view returns (uint256)
    {
        Campaign storage c = campaigns[campaignId];
        if (!c.exists) revert CampaignNotFound(campaignId);
        return c.totalDonated - c.totalDisbursed - c.totalRefunded;
    }

    /// @notice Check whether an address is an approved reviewer for a campaign.
    function isApprovedReviewer(uint256 campaignId, address reviewer)
        external view returns (bool)
    {
        return approvedReviewers[campaignId][reviewer];
    }

    /// @notice Get the number of reviewer approvals for a campaign allocation.
    function getAllocationApprovalCount(
        uint256 campaignId,
        uint256 allocationIndex
    ) external view returns (uint256) {
        return allocationApprovalCount[campaignId][allocationIndex];
    }
}
