// Deploy DonationTracker to the local Hardhat node and record the address.
//
// Usage: npx hardhat run scripts/deploy.js --network localhost
//
// Writes:
//   - deployments/local.json            { address, chainId, deployedAt }
//   - frontend/src/config/contract.json (updates "address" only; the ABI,
//     chainId and rpcUrl already in that file are preserved)

const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`Deploying DonationTracker with account: ${deployer.address}`);
  console.log(`Network: ${network.name}`);

  const DonationTracker = await ethers.getContractFactory("DonationTracker");
  const contract = await DonationTracker.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  console.log(`DonationTracker deployed to: ${address}`);
  console.log(`Chain ID: ${chainId}`);

  // 1. deployments/local.json
  const deploymentsDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(deploymentsDir, { recursive: true });
  const deployment = {
    address,
    chainId,
    deployedAt: new Date().toISOString(),
  };
  const deploymentPath = path.join(deploymentsDir, "local.json");
  fs.writeFileSync(deploymentPath, JSON.stringify(deployment, null, 2) + "\n");
  console.log(`Wrote ${deploymentPath}`);

  // 2. frontend/src/config/contract.json — set address, preserve everything else (incl. abi)
  const frontendConfigPath = path.join(
    __dirname,
    "..",
    "frontend",
    "src",
    "config",
    "contract.json"
  );
  const frontendConfig = JSON.parse(fs.readFileSync(frontendConfigPath, "utf8"));
  frontendConfig.address = address;
  frontendConfig.chainId = chainId;
  fs.writeFileSync(
    frontendConfigPath,
    JSON.stringify(frontendConfig, null, 2) + "\n"
  );
  console.log(
    `Updated ${frontendConfigPath} (address set, abi preserved: ${frontendConfig.abi.length} entries)`
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
