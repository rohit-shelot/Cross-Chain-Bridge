// ============================================================
// deploy-source.js
// Deploys BridgeToken + SourceBridge to the source network (Hostly)
// Usage: node scripts/deploy-source.js
// ============================================================

require("dotenv").config();
const { ethers } = require("ethers");

const BridgeTokenABI    = require("../abis/BridgeToken.json").abi;
const SourceBridgeABI   = require("../abis/SourceBridge.json").abi;

// Bytecodes would be injected from compilation artefacts in a real setup.
// For demonstration we reference them symbolically.
const BridgeTokenBytecode  = process.env.BRIDGE_TOKEN_BYTECODE  || "0x";
const SourceBridgeBytecode = process.env.SOURCE_BRIDGE_BYTECODE || "0x";

async function main() {
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
  console.log("  🚀  Deploying to Source Network (Hostly)  ")
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")

  const provider  = new ethers.JsonRpcProvider(process.env.SOURCE_RPC_URL);
  const deployer  = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const network   = await provider.getNetwork();

  console.log(`Network        : ${network.name}  (chainId: ${network.chainId})`);
  console.log(`Deployer       : ${deployer.address}`);
  const balance = await provider.getBalance(deployer.address);
  console.log(`Deployer Bal   : ${ethers.formatEther(balance)} ETH\n`);

  // ── 1. Deploy BridgeToken ────────────────────────────────────────────────
  console.log("📦  Deploying BridgeToken…");
  const TokenFactory = new ethers.ContractFactory(BridgeTokenABI, BridgeTokenBytecode, deployer);
  const token = await TokenFactory.deploy(
    process.env.TOKEN_NAME   || "HexBridge Token",
    process.env.TOKEN_SYMBOL || "HBT",
    deployer.address
  );
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  console.log(`   ✅  BridgeToken deployed  → ${tokenAddress}\n`);

  // ── 2. Deploy SourceBridge ───────────────────────────────────────────────
  console.log("📦  Deploying SourceBridge…");
  const BridgeFactory = new ethers.ContractFactory(SourceBridgeABI, SourceBridgeBytecode, deployer);
  const bridge = await BridgeFactory.deploy(
    tokenAddress,
    process.env.VALIDATOR_ADDRESS || deployer.address,
    deployer.address,
    30  // 0.3% fee
  );
  await bridge.waitForDeployment();
  const bridgeAddress = await bridge.getAddress();
  console.log(`   ✅  SourceBridge deployed → ${bridgeAddress}\n`);

  // ── 3. Authorise bridge as token minter ──────────────────────────────────
  console.log("🔗  Linking token → bridge…");
  const tx = await token.setBridge(bridgeAddress);
  await tx.wait();
  console.log(`   ✅  BridgeToken.bridge = ${bridgeAddress}\n`);

  // ── 4. Summary ────────────────────────────────────────────────────────────
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  Deployment Summary (Source / Hostly)");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`  TOKEN_ADDRESS         = ${tokenAddress}`);
  console.log(`  SOURCE_BRIDGE_ADDRESS = ${bridgeAddress}`);
  console.log("\n  👉  Copy these into your .env file!\n");

  return { tokenAddress, bridgeAddress };
}

main().catch((err) => {
  console.error("❌  Deployment failed:", err.message);
  process.exit(1);
});
