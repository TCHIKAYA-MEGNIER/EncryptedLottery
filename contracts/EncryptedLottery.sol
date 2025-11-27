// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, ebool, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title EncryptedLottery
/// @notice Participants buy encrypted lottery tickets. The contract selects a winner using VRF
///         on encrypted data, ensuring fairness and privacy.
/// @dev Design:
///      - Participants purchase tickets with encrypted numbers (1 to MAX_TICKET_NUMBER)
///      - Owner generates encrypted random winning number using FHE.randEuint32()
///      - Each participant can check if their ticket matches the winning number
///      - Winner can be revealed by owner or kept private
///      - Uses ZAMA FHE for complete privacy throughout the lottery process
contract EncryptedLottery is ZamaEthereumConfig {
    address public owner;

    /* -------- Reentrancy guard -------- */
    uint256 private _locked = 1;
    modifier nonReentrant() {
        require(_locked == 1, "reentrancy");
        _locked = 2;
        _;
        _locked = 1;
    }

    // Lottery state
    enum LotteryState {
        OPEN,
        CLOSED,
        WINNER_SELECTED
    }
    LotteryState public state;

    // Ticket price (in wei)
    uint256 public ticketPrice;

    // Maximum ticket number (range: 1 to MAX_TICKET_NUMBER)
    // Using 2^20 = 1,048,576 (power of 2 required for FHE.randEuint32 upper bound)
    uint32 public constant MAX_TICKET_NUMBER = 1048576;

    // Participants and their encrypted ticket numbers
    address[] private _participants;
    mapping(address => euint32) private _tickets;
    mapping(address => bool) private _hasTicket;

    // Encrypted winning number (generated using VRF)
    euint32 private _winningNumber;
    bool private _winningNumberGenerated;

    // Match results: participant => encrypted boolean (true if winner)
    mapping(address => ebool) private _matchResults;
    mapping(address => bool) private _hasMatchResult;

    // Events
    event TicketPurchased(address indexed participant);
    event LotteryClosed(address indexed by);
    event WinningNumberGenerated(address indexed by);
    event MatchChecked(address indexed participant);
    event WinnerRevealed(address indexed participant);
    event LotteryReset(address indexed by);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyOpen() {
        require(state == LotteryState.OPEN, "lottery not open");
        _;
    }

    modifier onlyClosed() {
        require(state == LotteryState.CLOSED, "lottery not closed");
        _;
    }

    modifier onlyWinnerSelected() {
        require(state == LotteryState.WINNER_SELECTED, "winner not selected");
        _;
    }

    /// @notice Constructor - initializes lottery with ticket price
    /// @param _ticketPrice Price per ticket in wei
    constructor(uint256 _ticketPrice) {
        owner = msg.sender;
        ticketPrice = _ticketPrice;
        state = LotteryState.OPEN;
        _winningNumberGenerated = false;
    }

    /// @notice Purchase a lottery ticket with an encrypted ticket number
    /// @param encryptedTicketNumber External encrypted ticket number (1 to MAX_TICKET_NUMBER)
    /// @param proof Coprocessor proof for the encrypted input
    /// @dev Participant must send exact ticket price in msg.value
    function buyTicket(
        externalEuint32 encryptedTicketNumber,
        bytes calldata proof
    ) external payable onlyOpen nonReentrant {
        require(msg.value == ticketPrice, "incorrect ticket price");
        require(!_hasTicket[msg.sender], "already purchased ticket");

        // Convert external encrypted input to internal handle
        euint32 ticketHandle = FHE.fromExternal(encryptedTicketNumber, proof);

        // Store ticket
        _tickets[msg.sender] = ticketHandle;
        _hasTicket[msg.sender] = true;
        _participants.push(msg.sender);

        // Grant permissions
        FHE.allowThis(ticketHandle);
        FHE.allow(ticketHandle, msg.sender);
        FHE.allow(ticketHandle, owner);

        emit TicketPurchased(msg.sender);
    }

    /// @notice Close the lottery (no more ticket purchases allowed)
    /// @dev Only owner can close the lottery
    function closeLottery() external onlyOwner onlyOpen {
        require(_participants.length > 0, "no participants");
        state = LotteryState.CLOSED;
        emit LotteryClosed(msg.sender);
    }

    /// @notice Generate encrypted random winning number using VRF
    /// @dev Uses FHE.randEuint32(upperBound) for pseudorandom generation
    ///      ⚠️ WARNING: Current implementation uses PRNG with public seed (not cryptographically secure)
    ///      Zama plans to implement secure FHE-based PRNG in future versions
    ///      Upper bound is MAX_TICKET_NUMBER (must be power of 2)
    ///      Generates random number in range [0, MAX_TICKET_NUMBER - 1]
    ///      Only owner can generate winning number after lottery is closed
    function generateWinningNumber() external onlyOwner onlyClosed {
        require(!_winningNumberGenerated, "winning number already generated");

        // Generate encrypted random number using ZAMA VRF with bounded range
        // Range: [0, MAX_TICKET_NUMBER - 1] = [0, 1048575]
        // Note: Adding 1 to shift range to [1, MAX_TICKET_NUMBER]
        euint32 randomZeroBased = FHE.randEuint32(MAX_TICKET_NUMBER);
        _winningNumber = FHE.add(randomZeroBased, FHE.asEuint32(1));

        _winningNumberGenerated = true;
        state = LotteryState.WINNER_SELECTED;

        // Grant permissions
        FHE.allowThis(_winningNumber);
        FHE.allow(_winningNumber, owner);

        emit WinningNumberGenerated(msg.sender);
    }

    /// @notice Check if caller's ticket matches the winning number
    /// @dev Computes encrypted comparison: ticket == winningNumber
    ///      Result is stored as encrypted boolean
    function checkMyTicket() external onlyWinnerSelected {
        require(_hasTicket[msg.sender], "no ticket");
        require(!_hasMatchResult[msg.sender], "already checked");

        // Compare encrypted ticket with encrypted winning number
        ebool isWinner = FHE.eq(_tickets[msg.sender], _winningNumber);

        // Store result
        _matchResults[msg.sender] = isWinner;
        _hasMatchResult[msg.sender] = true;

        // Grant permissions
        FHE.allowThis(isWinner);
        FHE.allow(isWinner, msg.sender);
        FHE.allow(isWinner, owner);

        emit MatchChecked(msg.sender);
    }

    /// @notice Owner can check match for any participant
    /// @param participant Address of the participant to check
    function checkTicketForParticipant(address participant) external onlyOwner onlyWinnerSelected {
        require(_hasTicket[participant], "participant has no ticket");
        require(!_hasMatchResult[participant], "already checked");

        // Compare encrypted ticket with encrypted winning number
        ebool isWinner = FHE.eq(_tickets[participant], _winningNumber);

        // Store result
        _matchResults[participant] = isWinner;
        _hasMatchResult[participant] = true;

        // Grant permissions
        FHE.allowThis(isWinner);
        FHE.allow(isWinner, participant);
        FHE.allow(isWinner, owner);

        emit MatchChecked(participant);
    }

    /// @notice Check all participants' tickets (batch operation)
    /// @dev Owner can run this to check all tickets at once
    function checkAllTickets() external onlyOwner onlyWinnerSelected {
        for (uint256 i = 0; i < _participants.length; i++) {
            address participant = _participants[i];
            if (!_hasMatchResult[participant]) {
                ebool isWinner = FHE.eq(_tickets[participant], _winningNumber);
                _matchResults[participant] = isWinner;
                _hasMatchResult[participant] = true;

                FHE.allowThis(isWinner);
                FHE.allow(isWinner, participant);
                FHE.allow(isWinner, owner);

                emit MatchChecked(participant);
            }
        }
    }

    /// @notice Get encrypted match result handle for caller
    /// @return bytes32 handle of the encrypted boolean result
    function getMyMatchResult() external view returns (bytes32) {
        require(_hasMatchResult[msg.sender], "match not checked");
        return FHE.toBytes32(_matchResults[msg.sender]);
    }

    /// @notice Owner can get match result handle for any participant
    /// @param participant Address to check
    /// @return bytes32 handle of the encrypted boolean result
    function getMatchResultForParticipant(address participant) external view onlyOwner returns (bytes32) {
        require(_hasMatchResult[participant], "match not checked");
        return FHE.toBytes32(_matchResults[participant]);
    }

    /// @notice Make a participant's match result publicly decryptable
    /// @param participant Address of the participant
    /// @dev Owner can reveal if someone won without revealing their ticket number
    function publishMatchResult(address participant) external onlyOwner {
        require(_hasMatchResult[participant], "match not checked");
        FHE.makePubliclyDecryptable(_matchResults[participant]);
        emit WinnerRevealed(participant);
    }

    /// @notice Make winning number publicly decryptable
    /// @dev This reveals the winning number to everyone
    function publishWinningNumber() external onlyOwner onlyWinnerSelected {
        FHE.makePubliclyDecryptable(_winningNumber);
    }

    /// @notice Grant access to view match result
    /// @param participant Participant whose result to share
    /// @param to Address to grant access to
    function grantAccessToMatchResult(address participant, address to) external onlyOwner {
        require(_hasMatchResult[participant], "match not checked");
        require(to != address(0), "invalid address");
        FHE.allow(_matchResults[participant], to);
    }

    /// @notice Get caller's encrypted ticket handle
    /// @return bytes32 handle of the encrypted ticket number
    function getMyTicket() external view returns (bytes32) {
        require(_hasTicket[msg.sender], "no ticket");
        return FHE.toBytes32(_tickets[msg.sender]);
    }

    /// @notice Get encrypted winning number handle (owner only)
    /// @return bytes32 handle of the encrypted winning number
    function getWinningNumberHandle() external view onlyOwner returns (bytes32) {
        require(_winningNumberGenerated, "winning number not generated");
        return FHE.toBytes32(_winningNumber);
    }

    /// @notice Get number of participants
    /// @return Total number of participants
    function getParticipantCount() external view returns (uint256) {
        return _participants.length;
    }

    /// @notice Get participant by index
    /// @param index Index in participants array
    /// @return Address of the participant
    function getParticipant(uint256 index) external view returns (address) {
        require(index < _participants.length, "invalid index");
        return _participants[index];
    }

    /// @notice Check if address has purchased a ticket
    /// @param participant Address to check
    /// @return True if participant has a ticket
    function hasTicket(address participant) external view returns (bool) {
        return _hasTicket[participant];
    }

    /// @notice Check if winning number has been generated
    /// @return True if winning number exists
    function isWinningNumberGenerated() external view returns (bool) {
        return _winningNumberGenerated;
    }

    /// @notice Withdraw contract balance (owner only)
    /// @dev Transfers all collected ticket fees to owner
    function withdraw() external onlyOwner nonReentrant {
        uint256 balance = address(this).balance;
        require(balance > 0, "no balance");
        payable(owner).transfer(balance);
    }

    /// @notice Reset lottery for a new round (owner only)
    /// @dev Clears all participants and resets state
    ///      WARNING: Only call after current lottery is complete
    ///      NOTE: Encrypted values (euint32, ebool) remain in storage but become inaccessible
    ///            through boolean flags. Cannot use 'delete' on encrypted types.
    function resetLottery() external onlyOwner {
        require(state == LotteryState.WINNER_SELECTED, "lottery must be completed");

        // Clear participant flags (encrypted values remain in storage but are inaccessible)
        for (uint256 i = 0; i < _participants.length; i++) {
            address participant = _participants[i];
            // Note: Cannot delete encrypted types (euint32, ebool)
            // Only clear boolean flags - this makes old data inaccessible
            delete _hasTicket[participant];
            delete _hasMatchResult[participant];
        }
        delete _participants;

        // Reset state
        state = LotteryState.OPEN;
        _winningNumberGenerated = false;

        emit LotteryReset(msg.sender);
    }

    /// @notice Update ticket price (owner only)
    /// @param newPrice New ticket price in wei
    /// @dev Can only be changed when lottery is OPEN and has no participants
    function updateTicketPrice(uint256 newPrice) external onlyOwner onlyOpen {
        require(_participants.length == 0, "cannot change price with participants");
        ticketPrice = newPrice;
    }

    /// @notice Get current lottery state as string
    /// @return Current state (OPEN, CLOSED, or WINNER_SELECTED)
    function getCurrentState() external view returns (string memory) {
        if (state == LotteryState.OPEN) return "OPEN";
        if (state == LotteryState.CLOSED) return "CLOSED";
        if (state == LotteryState.WINNER_SELECTED) return "WINNER_SELECTED";
        return "UNKNOWN";
    }

    /// @notice Get comprehensive lottery info for frontend
    /// @return participantCount Number of participants
    /// @return currentTicketPrice Current ticket price in wei
    /// @return currentState Current lottery state as string
    /// @return winningNumberGenerated Whether winning number has been generated
    function getLotteryInfo()
        external
        view
        returns (
            uint256 participantCount,
            uint256 currentTicketPrice,
            string memory currentState,
            bool winningNumberGenerated
        )
    {
        return (_participants.length, ticketPrice, this.getCurrentState(), _winningNumberGenerated);
    }
}
