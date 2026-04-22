// ============================================================
// deploy-destination.js
// Deploys WrappedToken + DestinationBridge to the destination network (Sofali)
// Usage: node scripts/deploy-destination.js
// ============================================================

require("dotenv").config();
const { ethers } = require("ethers");

const WrappedTokenABI       = require("../abis/WrappedToken.json").abi;
const DestinationBridgeABI  = require("../abis/DestinationBridge.json").abi;

const WrappedTokenBytecode      = process.env.WRAPPED_TOKEN_BYTECODE      || "0x";
const DestinationBridgeBytecode = process.env.DESTINATION_BRIDGE_BYTECODE || "0x";

async function main() {
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
  console.log("  🚀  Deploying to Destination Network (Sofali)  ")
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")

  const provider  = new ethers.JsonRpcProvider(process.env.DESTINATION_RPC_URL);
  const deployer  = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const network   = await provider.getNetwork();

  console.log(`Network        : ${network.name}  (chainId: ${network.chainId})`);
  console.log(`Deployer       : ${deployer.address}`);
  const balance = await provider.getBalance(deployer.address);
  console.log(`Deployer Bal   : ${ethers.formatEther(balance)} ETH\n`);

  const sourceTokenAddress = process.env.TOKEN_ADDRESS;
  if (!sourceTokenAddress) throw new Error("TOKEN_ADDRESS not set in .env");

  // ── 1. Deploy WrappedToken ───────────────────────────────────────────────
  console.log("📦  Deploying WrappedToken…");
  const WTokenFactory = new ethers.ContractFactory(WrappedTokenABI, WrappedTokenBytecode, deployer);
  const wrappedToken  = await WTokenFactory.deploy(
    process.env.WRAPPED_TOKEN_NAME   || "Wrapped HexBridge Token",
    process.env.WRAPPED_TOKEN_SYMBOL || "wHBT",
    "Hostly",
    sourceTokenAddress,
    deployer.address
  );
  await wrappedToken.waitForDeployment();
  const wrappedTokenAddress = await wrappedToken.getAddress();
  console.log(`   ✅  WrappedToken deployed      → ${wrappedTokenAddress}\n`);

  // ── 2. Deploy DestinationBridge ──────────────────────────────────────────
  console.log("📦  Deploying DestinationBridge…");
  const DBridgeFactory    = new ethers.ContractFactory(DestinationBridgeABI, DestinationBridgeBytecode, deployer);
  const destinationBridge = await DBridgeFactory.deploy(
    wrappedTokenAddress,
    process.env.VALIDATOR_ADDRESS || deployer.address,
    deployer.address
  );
  await destinationBridge.waitForDeployment();
  const destBridgeAddress = await destinationBridge.getAddress();
  console.log(`   ✅  DestinationBridge deployed → ${destBridgeAddress}\n`);

  // ── 3. Authorise destination bridge as WrappedToken minter ───────────────
  console.log("🔗  Linking wrapped token → destination bridge…");
  const tx = await wrappedToken.setBridge(destBridgeAddress);
  await tx.wait();
  console.log(`   ✅  WrappedToken.bridge = ${destBridgeAddress}\n`);

  // ── 4. Summary ────────────────────────────────────────────────────────────
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  Deployment Summary (Destination / Sofali)");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`  WRAPPED_TOKEN_ADDRESS       = ${wrappedTokenAddress}`);
  console.log(`  DESTINATION_BRIDGE_ADDRESS  = ${destBridgeAddress}`);
  console.log("\n  👉  Copy these into your .env file!\n");

  return { wrappedTokenAddress, destBridgeAddress };
}

main().catch((err) => {
  console.error("❌  Deployment failed:", err.message);
  process.exit(1);
});
