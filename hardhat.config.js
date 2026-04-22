/** @type {import('hardhat/config').HardhatUserConfig} */
require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

const PRIVATE_KEY = process.env.PRIVATE_KEY || "0x" + "0".repeat(64);

module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hostly: {
      url: process.env.SOURCE_RPC_URL || "https://rpc.ankr.com/hostly_testnet",
      chainId: parseInt(process.env.SOURCE_CHAIN_ID || "11155111"),
      accounts: [PRIVATE_KEY],
      gasPrice: "auto",
    },
    sofali: {
      url: process.env.DESTINATION_RPC_URL || "https://rpc.ankr.com/sofali_testnet",
      chainId: parseInt(process.env.DESTINATION_CHAIN_ID || "80001"),
      accounts: [PRIVATE_KEY],
      gasPrice: "auto",
    },
    localhost: {
      url: "http://127.0.0.1:8545",
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    currency: "USD",
  },
  etherscan: {
    apiKey: {
      hostly: process.env.ETHERSCAN_API_KEY || "",
      sofali: process.env.POLYGONSCAN_API_KEY || "",
    },
  },
  paths: {
    sources:   "./contracts",
    tests:     "./test",
    cache:     "./cache",
    artifacts: "./artifacts",
  },
};
