// ============================================================
// mint-tokens.js
// Mints initial token supply to the deployer on the source network.
// Usage: node scripts/mint-tokens.js
// ============================================================

require("dotenv").config();
const { ethers } = require("ethers");

const BridgeTokenABI = require("../abis/BridgeToken.json").abi;

async function main() {
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
  console.log("  🪙  Minting Initial Token Supply (Hostly)  ")
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")

  const requiredEnv = ["SOURCE_RPC_URL", "PRIVATE_KEY", "TOKEN_ADDRESS"];
  for (const key of requiredEnv) {
    if (!process.env[key]) throw new Error(`Missing env var: ${key}`);
  }

  const provider = new ethers.JsonRpcProvider(process.env.SOURCE_RPC_URL);
  const signer   = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const token    = new ethers.Contract(process.env.TOKEN_ADDRESS, BridgeTokenABI, signer);

  const recipient    = process.env.MINT_RECIPIENT || signer.address;
  const mintAmount   = ethers.parseEther(process.env.MINT_AMOUNT || "1000000"); // 1M tokens

  console.log(`Token contract : ${process.env.TOKEN_ADDRESS}`);
  console.log(`Recipient      : ${recipient}`);
  console.log(`Amount         : ${ethers.formatEther(mintAmount)} HBT`);

  const balanceBefore = await token.balanceOf(recipient);
  console.log(`Balance before : ${ethers.formatEther(balanceBefore)} HBT\n`);

  console.log("⏳  Sending mint transaction…");
  const tx = await token.mint(recipient, mintAmount);
  const receipt = await tx.wait();
  console.log(`   ✅  Minted! (tx: ${receipt.hash})\n`);

  const balanceAfter = await token.balanceOf(recipient);
  console.log(`Balance after  : ${ethers.formatEther(balanceAfter)} HBT`);
  console.log("\n✅  Minting complete!\n");
}

main().catch((err) => {
  console.error("❌  Minting failed:", err.message);
  process.exit(1);
});
