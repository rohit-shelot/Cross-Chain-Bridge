// ============================================================
// initialize-bridges.js
// Links SourceBridge ↔ DestinationBridge so they recognize each other.
// Run AFTER both deploy scripts.
// Usage: node scripts/initialize-bridges.js
// ============================================================

require("dotenv").config();
const { ethers } = require("ethers");

const SourceBridgeABI      = require("../abis/SourceBridge.json").abi;
const DestinationBridgeABI = require("../abis/DestinationBridge.json").abi;

async function main() {
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
  console.log("  🔗  Initializing Cross-Chain Bridge Links  ")
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")

  const requiredEnv = [
    "SOURCE_RPC_URL", "DESTINATION_RPC_URL", "PRIVATE_KEY",
    "SOURCE_BRIDGE_ADDRESS", "DESTINATION_BRIDGE_ADDRESS",
    "SOURCE_CHAIN_ID", "DESTINATION_CHAIN_ID"
  ];
  for (const key of requiredEnv) {
    if (!process.env[key]) throw new Error(`Missing env var: ${key}`);
  }

  const sourceProvider      = new ethers.JsonRpcProvider(process.env.SOURCE_RPC_URL);
  const destinationProvider = new ethers.JsonRpcProvider(process.env.DESTINATION_RPC_URL);
  const sourceSigner        = new ethers.Wallet(process.env.PRIVATE_KEY, sourceProvider);
  const destinationSigner   = new ethers.Wallet(process.env.PRIVATE_KEY, destinationProvider);

  const sourceBridge      = new ethers.Contract(process.env.SOURCE_BRIDGE_ADDRESS,      SourceBridgeABI,      sourceSigner);
  const destinationBridge = new ethers.Contract(process.env.DESTINATION_BRIDGE_ADDRESS, DestinationBridgeABI, destinationSigner);

  const srcChainId  = BigInt(process.env.SOURCE_CHAIN_ID);
  const destChainId = BigInt(process.env.DESTINATION_CHAIN_ID);

  // ── Step 1: Tell SourceBridge about the DestinationBridge ────────────────
  console.log(`📡  [Hostly] SourceBridge.setDestinationBridge(${destChainId}, ${process.env.DESTINATION_BRIDGE_ADDRESS})`);
  const tx1 = await sourceBridge.setDestinationBridge(destChainId, process.env.DESTINATION_BRIDGE_ADDRESS);
  await tx1.wait();
  console.log(`   ✅  Done (tx: ${tx1.hash})\n`);

  // ── Step 2: Tell DestinationBridge about the SourceBridge ────────────────
  console.log(`📡  [Sofali] DestinationBridge.setSourceBridge(${srcChainId}, ${process.env.SOURCE_BRIDGE_ADDRESS})`);
  const tx2 = await destinationBridge.setSourceBridge(srcChainId, process.env.SOURCE_BRIDGE_ADDRESS);
  await tx2.wait();
  console.log(`   ✅  Done (tx: ${tx2.hash})\n`);

  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  ✅  Bridge initialization complete!");
  console.log("  Both bridges are now linked and ready for use.");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
}

main().catch((err) => {
  console.error("❌  Initialization failed:", err.message);
  process.exit(1);
});
