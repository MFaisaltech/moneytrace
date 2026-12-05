require("@nomicfoundation/hardhat-ethers");

/**
 * Hardhat configuration for FundMe (DonationTracker).
 * Local development only — chainId 31337 on 127.0.0.1:8545.
 * The existing contract compiles UNMODIFIED (pragma solidity 0.8.28).
 */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  paths: {
    sources: "./contracts",
    artifacts: "./artifacts",
    cache: "./cache",
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
  },
};
