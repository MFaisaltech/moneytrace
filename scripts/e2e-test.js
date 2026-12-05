// End-to-end test for DonationTracker — PLAIN Node + ethers v6.
// NOT a Hardhat script. Run with:  node scripts/e2e-test.js
// Requires: a Hardhat node on http://127.0.0.1:8545 with the contract
// deployed (deployments/local.json present, written by scripts/deploy.js).
//
// This script runs its OWN fresh scenario: it creates brand-new campaigns on
// top of whatever already exists and never depends on seed campaign ids.
//
// LOCAL TEST KEYS ONLY: the private keys below are the well-known, publicly
// documented Hardhat development account keys (default test mnemonic).
// They are only ever valid on a local test chain — never use them elsewhere.
//
// NOTE on nonces: ethers v6 populates a transaction nonce from the
// "pending" block tag, which lags behind on Hardhat's automining node
// ("Nonce too low ... transactions can't be queued when automining").
// Worse, tx.wait() can resolve while the node still reports the previous
// block to eth_blockNumber / eth_getTransactionCount for a few hundred ms
// (verified empirically against this node). Every send below therefore
// (1) passes an explicit nonce read fresh from "latest", and (2) goes
// through sendAndWait(), which additionally polls until the sender's
// on-chain nonce has visibly passed the mined transaction before any
// further send happens.

const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const RPC_URL = "http://127.0.0.1:8545";

// Hardhat dev accounts 0..9 (public test keys — LOCAL TEST KEYS ONLY)
const PRIVATE_KEYS = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", // 0 creator
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d", // 1 donor
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a", // 2 donor
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6", // 3
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a", // 4
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba", // 5 reviewer
  "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e", // 6 reviewer
  "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356", // 7
  "0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97", // 8 recipient
  "0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6", // 9
];

const hash = (text) => ethers.sha256(ethers.toUtf8Bytes(text));
const ZERO_HASH = ethers.ZeroHash;

let failures = 0;
function pass(name) {
  console.log(`PASS: ${name}`);
}
function fail(name, detail) {
  failures += 1;
  console.log(`FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
}
function check(name, condition, detail) {
  if (condition) pass(name);
  else fail(name, detail);
}

// Run fn, expecting it to revert. If expectedName is given, the revert data /
// error text must mention that custom error name.
async function expectRevert(name, fn, expectedName) {
  try {
    const tx = await fn();
    if (tx && typeof tx.wait === "function") await tx.wait();
    fail(name, "transaction succeeded but a revert was expected");
  } catch (err) {
    if (expectedName) {
      const blob = `${err.message || ""} ${err.code || ""} ${err.data || ""} ${
        err.info ? JSON.stringify(err.info) : ""
      } ${err.shortMessage || ""} ${err.revert ? JSON.stringify(err.revert) : ""}`;
      if (blob.includes(expectedName)) {
        pass(`${name} (reverted with ${expectedName})`);
      } else {
        fail(name, `reverted, but not with ${expectedName}: ${err.shortMessage || err.message}`);
      }
    } else {
      pass(`${name} (reverted)`);
    }
  }
}

async function main() {
  const deployment = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "deployments", "local.json"), "utf8")
  );
  const frontendConfig = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "frontend", "src", "config", "contract.json"), "utf8")
  );
  const address = deployment.address;
  const abi = frontendConfig.abi;
  console.log(`E2E test against DonationTracker at ${address} via ${RPC_URL}\n`);

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const wallets = PRIVATE_KEYS.map((k) => new ethers.Wallet(k, provider));
  const [creator, donor, donor2, , , reviewer1, reviewer2, , recipient] = wallets;
  const contract = new ethers.Contract(address, abi, provider);

  // Fresh explicit nonce from "latest" (see header note).
  const nonce = (wallet) => provider.getTransactionCount(wallet.address, "latest");

  // Send via callFn(explicitNonce), wait for mining, then poll until the
  // sender's on-chain nonce visibly passes this transaction (see header).
  async function sendAndWait(wallet, callFn) {
    const tx = await callFn(await nonce(wallet));
    const txNonce = tx.nonce; // note: the *response* carries the nonce, the receipt does not
    const receipt = await tx.wait();
    for (let i = 0; i < 50; i++) {
      const count = await provider.getTransactionCount(wallet.address, "latest");
      if (count > txNonce) return receipt;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`chain state did not settle after tx ${tx.hash}`);
  }

  async function createCampaign(description, goalEth, deadline, reviewers) {
    const receipt = await sendAndWait(creator, (n) =>
      contract
        .connect(creator)
        .createCampaign(hash(description), ethers.parseEther(goalEth), deadline, reviewers, { nonce: n })
    );
    for (const log of receipt.logs) {
      try {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === "CampaignCreated") return Number(parsed.args.campaignId);
      } catch (_) {
        /* not our event */
      }
    }
    throw new Error("CampaignCreated event not found");
  }

  const now = Number((await provider.getBlock("latest")).timestamp);
  const DAY = 24 * 60 * 60;
  const reviewers = [reviewer1.address, reviewer2.address];

  // ---------------------------------------------------------- a. create
  let idA;
  try {
    const first = await createCampaign("E2E probe campaign", "1", now + 30 * DAY, reviewers);
    const second = await createCampaign("E2E main campaign - clean water wells", "1", now + 30 * DAY, reviewers);
    check("a. create campaign succeeds and id increments", second === first + 1, `first=${first} second=${second}`);
    idA = second;
  } catch (err) {
    fail("a. create campaign succeeds and id increments", err.shortMessage || err.message);
    throw err;
  }

  // ---------------------------------------------------------- b. donate
  try {
    await sendAndWait(donor, (n) =>
      contract.connect(donor).donate(idA, hash("E2E donation"), {
        value: ethers.parseEther("1.0"),
        nonce: n,
      })
    );
    const c = await contract.getCampaign(idA);
    check(
      "b. donate 1 ETH succeeds, totalDonated updates",
      c.totalDonated === ethers.parseEther("1.0"),
      `totalDonated=${ethers.formatEther(c.totalDonated)}`
    );
  } catch (err) {
    fail("b. donate 1 ETH succeeds, totalDonated updates", err.shortMessage || err.message);
  }

  // ---------------------------------------------------------- c. bad donations revert
  await expectRevert(
    "c1. donate 0 ETH reverts",
    async () => contract.connect(donor).donate(idA, ZERO_HASH, { value: 0n, nonce: await nonce(donor) }),
    "DonationMustBePositive"
  );
  await expectRevert(
    "c2. donate to nonexistent campaign reverts",
    async () =>
      contract.connect(donor).donate(999999, ZERO_HASH, {
        value: ethers.parseEther("0.1"),
        nonce: await nonce(donor),
      }),
    "CampaignNotFound"
  );

  // ---------------------------------------------------------- d. allocate permissions
  await expectRevert(
    "d1. allocate by non-creator reverts",
    async () =>
      contract
        .connect(donor)
        .allocate(idA, ethers.parseEther("0.5"), hash("Supplies"), hash("PO-E2E-1"), {
          nonce: await nonce(donor),
        }),
    "NotCampaignCreator"
  );
  try {
    await sendAndWait(creator, (n) =>
      contract
        .connect(creator)
        .allocate(idA, ethers.parseEther("1.0"), hash("Supplies"), hash("PO-E2E-1"), { nonce: n })
    );
    const allocs = await contract.getAllocations(idA);
    check(
      "d2. allocate by creator succeeds",
      allocs.length === 1 && allocs[0].amount === ethers.parseEther("1.0"),
      `allocations=${allocs.length}`
    );
  } catch (err) {
    fail("d2. allocate by creator succeeds", err.shortMessage || err.message);
  }

  // ---------------------------------------------------------- e. approvals
  await expectRevert(
    "e1. approveAllocation by non-reviewer reverts",
    async () => contract.connect(donor).approveAllocation(idA, 0, { nonce: await nonce(donor) }),
    "NotApprovedReviewer"
  );
  try {
    await sendAndWait(reviewer1, (n) =>
      contract.connect(reviewer1).approveAllocation(idA, 0, { nonce: n })
    );
    const count = await contract.getAllocationApprovalCount(idA, 0);
    check("e2. approveAllocation by reviewer succeeds", count === 1n, `count=${count}`);
  } catch (err) {
    fail("e2. approveAllocation by reviewer succeeds", err.shortMessage || err.message);
  }
  await expectRevert(
    "e3. duplicate approval by same reviewer reverts",
    async () =>
      contract.connect(reviewer1).approveAllocation(idA, 0, { nonce: await nonce(reviewer1) }),
    "AllocationAlreadyApproved"
  );

  // ---------------------------------------------------------- f. disburse
  // Campaign A goal is 1 ETH and 1 ETH was donated -> goal reached, so the
  // only blocker for this first disburse attempt is the missing 2nd approval.
  await expectRevert(
    "f1. disburse with only 1 approval reverts",
    async () =>
      contract
        .connect(creator)
        .disburse(idA, recipient.address, ethers.parseEther("1.0"), 0, hash("Receipt-E2E-1"), {
          nonce: await nonce(creator),
        }),
    "InsufficientApprovals"
  );
  try {
    await sendAndWait(reviewer2, (n) =>
      contract.connect(reviewer2).approveAllocation(idA, 0, { nonce: n })
    );
    const before = await provider.getBalance(recipient.address);
    await sendAndWait(creator, (n) =>
      contract
        .connect(creator)
        .disburse(idA, recipient.address, ethers.parseEther("1.0"), 0, hash("Receipt-E2E-1"), { nonce: n })
    );
    const after = await provider.getBalance(recipient.address);
    const c = await contract.getCampaign(idA);
    check(
      "f2. disburse after 2nd approval succeeds, recipient balance increases",
      after - before === ethers.parseEther("1.0") && c.totalDisbursed === ethers.parseEther("1.0"),
      `recipient delta=${ethers.formatEther(after - before)} totalDisbursed=${ethers.formatEther(c.totalDisbursed)}`
    );
  } catch (err) {
    fail("f2. disburse after 2nd approval succeeds, recipient balance increases", err.shortMessage || err.message);
  }

  // ---------------------------------------------------------- g. refunds
  await expectRevert(
    "g1. refund on active not-yet-deadline campaign reverts",
    async () => contract.connect(donor).refund(idA, { nonce: await nonce(donor) }),
    "RefundNotAvailable"
  );

  // Fresh short-deadline, missed-goal campaign for the refund flow.
  try {
    const t = Number((await provider.getBlock("latest")).timestamp);
    const idR = await createCampaign("E2E refund campaign - will miss its goal", "10", t + 3, reviewers);
    await sendAndWait(donor2, (n) =>
      contract.connect(donor2).donate(idR, ZERO_HASH, {
        value: ethers.parseEther("0.7"),
        nonce: n,
      })
    );

    await provider.send("evm_increaseTime", [30]);
    await provider.send("evm_mine", []);

    await sendAndWait(donor2, (n) => contract.connect(donor2).refund(idR, { nonce: n }));
    const c = await contract.getCampaign(idR);
    check(
      "g2. refund after deadline on missed-goal campaign succeeds, totalRefunded exact",
      c.totalRefunded === ethers.parseEther("0.7"),
      `totalRefunded=${ethers.formatEther(c.totalRefunded)}`
    );

    await expectRevert(
      "g3. second refund reverts",
      async () => contract.connect(donor2).refund(idR, { nonce: await nonce(donor2) }),
      "RefundAlreadyClaimed"
    );
  } catch (err) {
    fail("g2/g3. refund flow", err.shortMessage || err.message);
  }

  console.log("");
  if (failures > 0) {
    console.log(`RESULT: ${failures} case(s) FAILED`);
    process.exit(1);
  }
  console.log("RESULT: ALL E2E CASES PASSED");
}

main().catch((err) => {
  console.error("E2E aborted:", err);
  process.exit(1);
});
