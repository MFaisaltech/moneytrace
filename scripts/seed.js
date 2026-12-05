// Seed DonationTracker with realistic demo campaigns.
//
// Usage: npx hardhat run scripts/seed.js --network localhost
//
// IMPORTANT: this script assumes a FRESH chain (a newly started
// `npx hardhat node` + a fresh deploy). Campaign ids are sequential from 0,
// so re-running it against a chain that already has campaigns will create
// campaigns 4, 5, 6, ... instead of recreating 0-3.
//
// Account roles (standard Hardhat dev accounts, getSigners order):
//   [0]       creator  — "FundMe Foundation"
//   [1],[2],[3] donors
//   [5],[6],[7] reviewers
//   [8],[9]   recipients / vendors
//
// Hash convention (same as demo/): SHA-256 of the plain-text string, as bytes32.

const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const hash = (text) => ethers.sha256(ethers.toUtf8Bytes(text));
const ZERO_HASH = ethers.ZeroHash;

async function latestTimestamp() {
  const block = await ethers.provider.getBlock("latest");
  return Number(block.timestamp);
}

async function createCampaign(contract, creator, description, goalEth, deadline, reviewers) {
  const tx = await contract
    .connect(creator)
    .createCampaign(hash(description), ethers.parseEther(goalEth), deadline, reviewers);
  const receipt = await tx.wait();
  for (const log of receipt.logs) {
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed && parsed.name === "CampaignCreated") {
        return Number(parsed.args.campaignId);
      }
    } catch (_) {
      /* not our event */
    }
  }
  throw new Error("CampaignCreated event not found in receipt");
}

async function main() {
  const deploymentPath = path.join(__dirname, "..", "deployments", "local.json");
  if (!fs.existsSync(deploymentPath)) {
    throw new Error("deployments/local.json not found — run scripts/deploy.js first");
  }
  const { address } = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));

  const signers = await ethers.getSigners();
  const creator = signers[0]; // FundMe Foundation
  const donor1 = signers[1];
  const donor2 = signers[2];
  const donor3 = signers[3];
  const reviewer1 = signers[5];
  const reviewer2 = signers[6];
  const reviewer3 = signers[7];
  const recipient1 = signers[8]; // e.g. WaterTech / book supplier
  const recipient2 = signers[9];

  const contract = await ethers.getContractAt("DonationTracker", address, creator);
  console.log(`Seeding DonationTracker at ${address}`);
  console.log(`Creator (FundMe Foundation): ${creator.address}`);

  const now = await latestTimestamp();
  const DAY = 24 * 60 * 60;

  // ---------------------------------------------------------------- C0
  // Clean Water Initiative — ACTIVE, mid-funding (3.5 / 5 ETH)
  const c0 = await createCampaign(
    contract,
    creator,
    "Clean Water Initiative - Providing clean drinking water to underserved communities in East Africa through portable filtration units distributed to rural villages.",
    "5",
    now + 30 * DAY,
    [reviewer1.address, reviewer2.address, reviewer3.address]
  );
  await (await contract.connect(donor1).donate(c0, hash("For the children"), { value: ethers.parseEther("2.0") })).wait();
  await (await contract.connect(donor2).donate(c0, ZERO_HASH, { value: ethers.parseEther("1.5") })).wait();
  console.log(`C${c0} Clean Water Initiative: donated 3.5 / 5 ETH (active, mid-funding)`);

  // ---------------------------------------------------------------- C1
  // School Books for Rural Kids — goal reached, one disbursement done,
  // one allocation left at 1/2 approvals (pending reviewer work)
  const c1 = await createCampaign(
    contract,
    creator,
    "School Books for Rural Kids - Textbooks, library furniture and learning supplies for rural primary schools.",
    "4",
    now + 20 * DAY,
    [reviewer1.address, reviewer2.address, reviewer3.address]
  );
  await (await contract.connect(donor1).donate(c1, hash("Education changes everything"), { value: ethers.parseEther("2.5") })).wait();
  await (await contract.connect(donor3).donate(c1, ZERO_HASH, { value: ethers.parseEther("2.0") })).wait();

  // Allocation A0: 2.0 ETH textbooks — approved by reviewers 5 and 6, then disbursed to acct8
  await (await contract.connect(creator).allocate(
    c1,
    ethers.parseEther("2.0"),
    hash("Textbooks and supplies"),
    hash("Purchase order PO-2026-0512 from EduBooks Ltd. for textbooks and school supplies, total 2.0 ETH.")
  )).wait();
  await (await contract.connect(reviewer1).approveAllocation(c1, 0)).wait();
  await (await contract.connect(reviewer2).approveAllocation(c1, 0)).wait();
  await (await contract.connect(creator).disburse(
    c1,
    recipient1.address,
    ethers.parseEther("2.0"),
    0,
    hash("Delivery receipt DR-2026-0512 confirming receipt of textbooks and supplies at the regional school depot.")
  )).wait();

  // Allocation A1: 1.5 ETH library furniture — approved by reviewer 5 only (1/2, pending)
  await (await contract.connect(creator).allocate(
    c1,
    ethers.parseEther("1.5"),
    hash("Library furniture"),
    hash("Quotation Q-2026-0331 from Rural Furnishers for library tables, chairs and shelving, total 1.5 ETH.")
  )).wait();
  await (await contract.connect(reviewer1).approveAllocation(c1, 1)).wait();
  console.log(`C${c1} School Books for Rural Kids: donated 4.5 / 4 ETH, A0 disbursed 2.0 ETH to ${recipient1.address}, A1 pending (1/2 approvals)`);

  // ---------------------------------------------------------------- C2
  // Emergency Shelter Program — goal missed, deadline about to pass,
  // becomes refund-eligible. Refund is NOT called here (left for UI/tests).
  const c2 = await createCampaign(
    contract,
    creator,
    "Emergency Shelter Program - Temporary housing for families displaced by flooding in coastal regions.",
    "100",
    (await latestTimestamp()) + 120,
    [reviewer1.address, reviewer2.address]
  );
  await (await contract.connect(donor1).donate(c2, ZERO_HASH, { value: ethers.parseEther("1.0") })).wait();
  // Advance chain time past the deadline so refunds open up.
  await ethers.provider.send("evm_increaseTime", [300]);
  await ethers.provider.send("evm_mine", []);
  console.log(`C${c2} Emergency Shelter Program: donated 1.0 / 100 ETH, deadline advanced past — refund-eligible (refund NOT claimed)`);

  // ---------------------------------------------------------------- C3
  // Community Health Clinic — goal exactly met, then finalized
  const c3 = await createCampaign(
    contract,
    creator,
    "Community Health Clinic - A rural community health clinic providing maternal care, vaccinations and basic diagnostics.",
    "3",
    (await latestTimestamp()) + 10 * DAY,
    [reviewer2.address, reviewer3.address]
  );
  await (await contract.connect(donor2).donate(c3, hash("For our community"), { value: ethers.parseEther("3.0") })).wait();
  await (await contract.connect(creator).finalizeCampaign(c3)).wait();
  console.log(`C${c3} Community Health Clinic: donated 3.0 / 3 ETH, finalized`);

  // ---------------------------------------------------------------- Summary
  const names = {
    [c0]: "Clean Water Initiative",
    [c1]: "School Books for Rural Kids",
    [c2]: "Emergency Shelter Program",
    [c3]: "Community Health Clinic",
  };
  const statusName = (s) => (Number(s) === 0 ? "Active" : "Finalized");

  console.log("\n=== Seed summary ===");
  console.log(`Contract: ${address}`);
  console.log("ID | Campaign                      | Status    | Donated (ETH) | Goal (ETH) | Allocated | Disbursed | Refunded | Balance");
  console.log("---+-------------------------------+-----------+---------------+------------+-----------+-----------+----------+--------");
  for (const id of [c0, c1, c2, c3]) {
    const c = await contract.getCampaign(id);
    const fmt = (v) => ethers.formatEther(v);
    console.log(
      `${String(id).padEnd(2)} | ${names[id].padEnd(29)} | ${statusName(c.status).padEnd(9)} | ` +
      `${fmt(c.totalDonated).padEnd(13)} | ${fmt(c.goalAmount).padEnd(10)} | ${fmt(c.totalAllocated).padEnd(9)} | ` +
      `${fmt(c.totalDisbursed).padEnd(9)} | ${fmt(c.totalRefunded).padEnd(8)} | ${fmt(await contract.getCampaignBalance(id))}`
    );
  }
  console.log(`\nPending reviewer work: campaign ${c1} allocation 1 has ${await contract.getAllocationApprovalCount(c1, 1)} / 2 approvals.`);
  console.log(`Refund available: campaign ${c2}, donor ${donor1.address} can reclaim 1.0 ETH via the UI.`);
  // recipient2 is part of the documented account layout; referenced here so the
  // seed's role table stays accurate for future campaigns.
  void recipient2;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
