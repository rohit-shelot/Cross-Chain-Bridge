// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title WrappedToken
 * @notice Wrapped representation of BridgeToken deployed on the destination
 *         network (Sofali). Minted 1:1 when tokens are locked on Hostly.
 *         Burned when the user wishes to bridge back.
 */
contract WrappedToken is ERC20, Ownable, Pausable {
    // ── Events ────────────────────────────────────────────────────────────────
    event Minted(address indexed to, uint256 amount, uint256 srcNonce);
    event Burned(address indexed from, uint256 amount);
    event BridgeUpdated(address indexed oldBridge, address indexed newBridge);

    // ── State ─────────────────────────────────────────────────────────────────
    address public bridge;
    string public sourceNetwork;
    address public sourceToken;

    // ── Modifiers ─────────────────────────────────────────────────────────────
    modifier onlyBridge() {
        require(msg.sender == bridge || msg.sender == owner(), "WrappedToken: not authorised");
        _;
    }

    // ── Constructor ───────────────────────────────────────────────────────────
    constructor(
        string memory name_,
        string memory symbol_,
        string memory sourceNetwork_,
        address sourceToken_,
        address initialOwner_
    ) ERC20(name_, symbol_) Ownable(initialOwner_) {
        sourceNetwork = sourceNetwork_;
        sourceToken = sourceToken_;
    }

    // ── Admin ─────────────────────────────────────────────────────────────────

    function setBridge(address newBridge) external onlyOwner {
        require(newBridge != address(0), "WrappedToken: zero address");
        address old = bridge;
        bridge = newBridge;
        emit BridgeUpdated(old, newBridge);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    // ── Mint / Burn ───────────────────────────────────────────────────────────

    function mint(address to, uint256 amount, uint256 srcNonce)
        external
        onlyBridge
        whenNotPaused
    {
        _mint(to, amount);
        emit Minted(to, amount, srcNonce);
    }

    function burn(address from, uint256 amount) external onlyBridge whenNotPaused {
        _burn(from, amount);
        emit Burned(from, amount);
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override whenNotPaused {
        super._update(from, to, value);
    }
}
