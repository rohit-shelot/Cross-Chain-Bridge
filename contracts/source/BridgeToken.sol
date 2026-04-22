// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title BridgeToken
 * @notice Native ERC-20 token deployed on the source network (Hostly).
 *         Ownership is granted to the SourceBridge contract which is the
 *         sole authority allowed to mint or burn supply.
 */
contract BridgeToken is ERC20, Ownable, Pausable {
    // ── Events ──────────────────────────────────────────────────────────────
    event Minted(address indexed to, uint256 amount);
    event Burned(address indexed from, uint256 amount);
    event BridgeUpdated(address indexed oldBridge, address indexed newBridge);

    // ── State ────────────────────────────────────────────────────────────────
    address public bridge;
    uint256 public constant MAX_SUPPLY = 1_000_000_000 * 10 ** 18; // 1 billion tokens
    uint8 private _decimals = 18;

    // ── Modifiers ────────────────────────────────────────────────────────────
    modifier onlyBridge() {
        require(msg.sender == bridge || msg.sender == owner(), "BridgeToken: not authorised");
        _;
    }

    // ── Constructor ──────────────────────────────────────────────────────────
    constructor(
        string memory name_,
        string memory symbol_,
        address initialOwner_
    ) ERC20(name_, symbol_) Ownable(initialOwner_) {}

    // ── Admin ────────────────────────────────────────────────────────────────

    /**
     * @notice Update the bridge contract address.
     * @param newBridge Address of the new SourceBridge contract.
     */
    function setBridge(address newBridge) external onlyOwner {
        require(newBridge != address(0), "BridgeToken: zero address");
        address old = bridge;
        bridge = newBridge;
        emit BridgeUpdated(old, newBridge);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ── Mint / Burn ──────────────────────────────────────────────────────────

    /**
     * @notice Mint tokens to a recipient. Called during initial supply distribution.
     * @param to      Recipient address.
     * @param amount  Amount in wei (18 decimals).
     */
    function mint(address to, uint256 amount) external onlyBridge whenNotPaused {
        require(totalSupply() + amount <= MAX_SUPPLY, "BridgeToken: max supply exceeded");
        _mint(to, amount);
        emit Minted(to, amount);
    }

    /**
     * @notice Burn tokens from a holder. Called by the bridge when tokens are locked.
     * @param from    Token holder.
     * @param amount  Amount to burn.
     */
    function burnFrom(address from, uint256 amount) external onlyBridge whenNotPaused {
        _burn(from, amount);
        emit Burned(from, amount);
    }

    // ── Internal ─────────────────────────────────────────────────────────────

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override whenNotPaused {
        super._update(from, to, value);
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }
}
