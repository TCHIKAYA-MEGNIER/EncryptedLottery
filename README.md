# 🎰 Encrypted Lottery — FHE-Powered Fair Random Lottery

A decentralized lottery with Fully Homomorphic Encryption (FHE) powered by **ZAMA FHEVM**. Ticket numbers are stored
encrypted, winners are generated via FHE VRF, and results remain confidential until revealed.

> **Deployed Contract (Sepolia):** `0x95aA8d329065D33B4ce20acC1932EC3e7C8FbB5f`

---

## 📖 Project Description

**Encrypted Lottery** demonstrates the unique capabilities of ZAMA FHEVM for creating fair lotteries with **complete
privacy**:

### 🔐 Key FHE Features

1. **Encrypted Tickets** — Each participant's ticket number is stored as `euint32` (encrypted 32-bit number)
2. **FHE VRF** — Winning number is generated via `FHE.randEuint32()` (pseudorandom number on encrypted data)
3. **Private Comparison** — `FHE.eq(ticket, winningNumber)` computes matches WITHOUT revealing numbers
4. **Selective Revelation** — Results can be decrypted only for specific users (signed decrypt) or publicly (after owner
   publication)

### 🎯 Advantages Over Traditional Lotteries

| Traditional Lottery               | Encrypted Lottery (FHE)                             |
| --------------------------------- | --------------------------------------------------- |
| ❌ Tickets visible on-chain       | ✅ Tickets encrypted                                |
| ❌ VRF can be manipulated         | ✅ FHE PRNG on encrypted data                       |
| ❌ Results public for everyone    | ✅ Private decryption for participants              |
| ❌ Possible front-running attacks | ✅ Impossible to see others' choices before closing |

---

## 🏗️ Project Architecture

```
fhevm-hardhat-template/
├── contracts/
│   └── EncryptedLottery.sol    # Main smart contract
├── deploy/
│   └── deploy.ts                # Deployment script
├── test/
│   └── EncryptedLottery.ts      # Tests (Hardhat + Mock FHEVM)
├── frontend/
│   ├── server.js                # HTTPS server (for signed decrypt)
│   └── public/
│       └── index.html           # SPA frontend (purple/pink neon theme)
├── hardhat.config.ts
└── package.json
```

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** ≥ 20
- **npm** ≥ 7.0.0
- **MetaMask** (with Sepolia testnet ETH)

### 1️⃣ Install Dependencies

```bash
npm install
```

### 2️⃣ Setup Environment Variables

```bash
# Set mnemonic for deployment
npx hardhat vars set MNEMONIC

# Infura API key for Sepolia
npx hardhat vars set INFURA_API_KEY

# (Optional) Etherscan for verification
npx hardhat vars set ETHERSCAN_API_KEY
```

---

## 🔧 Backend (Smart Contract)

### Compilation

```bash
npm run compile
```

### Testing (Local Mock FHEVM)

```bash
npm run test
```

**Example output:**

```
  EncryptedLottery
    Deployment
      ✓ Should deploy with correct initial state
    Ticket Purchase
      ✓ Should allow users to buy tickets with encrypted numbers
      ✓ Should reject duplicate ticket purchases
    Lottery Lifecycle
      ✓ Should close lottery (owner only)
      ✓ Should generate winning number with FHE VRF
      ✓ Should check match results (encrypted)
```

### Deploy to Sepolia Testnet

```bash
# Deploy with default ticket price (0.001 ETH)
npm run deploy:sepolia

# OR with custom price (e.g. 0.005 ETH = 5000000000000000 wei)
CONSTRUCTOR_ARGS='["5000000000000000"]' npm run deploy:sepolia
```

**Example output:**

```
✅ Deployed EncryptedLottery to: 0x95aA8d329065D33B4ce20acC1932EC3e7C8FbB5f
   Owner: 0x2F28dCd7a30F33BC21a1847Ad98C53966F2038B8
   Ticket Price: 0.001 ETH
```

### Verify on Etherscan

```bash
npx hardhat verify --network sepolia 0x95aA8d329065D33B4ce20acC1932EC3e7C8FbB5f "1000000000000000"
```

---

## 🎨 Frontend (Single Page Application)

### Run HTTPS Server (Recommended)

HTTPS is required for **signed decrypt** (userDecrypt with EIP-712 signature).

```bash
cd frontend
node server.js
```

**Output:**

```
✅ HTTPS Server running on https://localhost:3443
✅ Signed decrypt (userDecrypt) will work!

⚠️  You may need to accept the self-signed certificate in your browser
```

**Open:** `https://localhost:3443`

1. Chrome: **Advanced** → **Proceed to localhost (unsafe)**
2. Firefox: **Advanced** → **Accept the Risk and Continue**

### Alternative: HTTP Server (Public Decrypt Only)

If HTTPS is not needed (using only public decrypt):

```bash
cd frontend/public
python3 -m http.server 3000
```

**Open:** `http://localhost:3000`

⚠️ **Limitation:** Signed decrypt (EIP-712) will NOT work via `http://`

---

## 🎮 Demo Flow (Step-by-Step Guide)

### A. Preparation (Owner)

1. **Connect MetaMask** to Sepolia
2. Ensure your account = contract owner
3. Lottery starts in **OPEN** state

### B. Buying Tickets (Participants)

1. **Participant 1**:
   - Connect wallet (different account)
   - Enter ticket number (1-1,048,576)
   - Click **"🔐 Encrypt & Buy Ticket"**
   - Confirm transaction (0.001 ETH)
   - 📜 **Console Logs:**
     ```
     🎲 [BUY] Buying ticket with number: 777
     🔒 [ENCRYPT] Encrypting ticket number with FHE...
     🔑 [ENCRYPT] Encrypted ticket handle: 0x123abc...
     ⛓️ [TX] Submitted: 0xdef456...
     ✅ [TX] Transaction confirmed!
     ✅ [BUY] Ticket purchased successfully!
     ```

2. **Participant 2, 3...** (repeat from different accounts)

### C. Generate Winner (Owner)

1. Switch to **owner account**
2. Click **"🔒 Close Lottery"** (no more new participants)
3. Click **"🎰 Generate Winning Number"**
   - 📜 **Console:**
     ```
     🎰 [OWNER] Generating winning number with FHE VRF...
     ⏳ [FHE] Computing FHE.randEuint32()...
     ✅ [OWNER] Winning number generated (encrypted)!
     ```
4. Click **"✅ Check All Tickets"** (batch check ALL tickets)
5. Click **"📢 Publish Winning Number"** (allow public decrypt)

### D. Check Results (Participants)

1. Switch to **participant** account
2. **DO NOT** click "Check My Ticket" (already checked via "Check All")
3. Click **"🔓 Decrypt (Public)"**
   - 📜 **Console:**
     ```
     🔓 [DECRYPT] Decrypting (public method)...
     🎉 [DECRYPT] Result: WINNER!   // OR "Not winner"
     ```
4. See result on UI:
   - 🎉 **WINNER!** (green box)
   - ❌ **Not a winner** (red box)

### Alternative: Signed Decrypt (Without Owner Publication)

If owner did NOT publish results, participant can use:

1. Click **"🔐 Decrypt (Signed)"** (requires HTTPS)
2. MetaMask will request **EIP-712 signature**
3. Relayer decrypts only for you (privately)

---

## 📋 Example Commands

### Local Development

```bash
# Compile contracts
npm run compile

# Run tests
npm run test

# Coverage
npm run coverage

# Linting
npm run lint
```

### Deploy and Verify

```bash
# Deploy to Sepolia
npm run deploy:sepolia

# Verify contract (replace ADDRESS and TICKET_PRICE)
npx hardhat verify --network sepolia <ADDRESS> "<TICKET_PRICE_IN_WEI>"

# Example:
npx hardhat verify --network sepolia 0x95aA8d329065D33B4ce20acC1932EC3e7C8FbB5f "1000000000000000"
```

### Frontend

```bash
# HTTPS server (supports signed decrypt)
cd frontend && node server.js

# HTTP server (public decrypt only)
cd frontend/public && python3 -m http.server 3000
```

---

## 📝 Smart Contract API

### Public Functions

#### `buyTicket(euint32 encryptedTicketNumber, bytes proof)` payable

Buy a ticket with encrypted number.

**Parameters:**

- `encryptedTicketNumber` — Handle of encrypted number (1-1,048,576)
- `proof` — Input proof from ZAMA Relayer SDK

**Requirements:**

- `msg.value == ticketPrice`
- Lottery state = OPEN
- Participant has not bought ticket yet

---

#### `closeLottery()` onlyOwner

Close the lottery (no longer accept tickets).

---

#### `generateWinningNumber()` onlyOwner

Generate winning number via `FHE.randEuint32()`.

**Requirements:** State = CLOSED

---

#### `checkMyTicket()` / `checkAllTickets()`

Check if ticket matches winning number (encrypted).

**Returns:** `ebool` (encrypted result true/false)

---

#### `publishWinningNumber()` onlyOwner

Publish winning number for public decrypt.

---

### View Functions

```solidity
function getCurrentState() external view returns (string memory);
function getParticipantCount() external view returns (uint256);
function isWinningNumberGenerated() external view returns (bool);
function hasTicket(address participant) external view returns (bool);
function getMyTicket() external view returns (bytes32); // encrypted handle
function getMyMatchResult() external view returns (bytes32); // encrypted handle
```

---

## 🔍 Technical Details

### FHE Data Types

| Type      | Description                              | Usage                                |
| --------- | ---------------------------------------- | ------------------------------------ |
| `euint32` | Encrypted 32-bit number                  | Ticket number, winning number        |
| `ebool`   | Encrypted boolean                        | Match result (winner/loser)          |
| `bytes32` | Handle (reference to encrypted variable) | Transfer between contract & frontend |

### FHE Operations

```solidity
// Generate random number (PRNG with public seed)
euint32 random = FHE.randEuint32(upperBound);

// Compare encrypted numbers
ebool isMatch = FHE.eq(ticket, winningNumber);

// Allow for public decryption
FHE.allow(winningNumber, msg.sender);
```

### ZAMA Relayer SDK (Frontend)

```javascript
// 1. Initialize
const relayer = await createInstance({
  ...SepoliaConfig,
  relayerUrl: 'https://relayer.testnet.zama.org',
  gatewayUrl: 'https://gateway.testnet.zama.org',
  network: window.ethereum
});

// 2. Encrypt input
const enc = relayer.createEncryptedInput(contractAddress, userAddress);
enc.add32(ticketNumber);
const { handles, inputProof } = await enc.encrypt();

// 3. Send transaction
await contract.buyTicket(handles[0], inputProof, { value: price });

// 4. Public decrypt
const result = await relayer.publicDecrypt([{
  handle: resultHandle,
  contractAddress
}]);

// 5. Signed decrypt (EIP-712)
const kp = await generateKeypair();
const eip = relayer.createEIP712(...);
const sig = await signer.signTypedData(...);
const result = await relayer.userDecrypt([...], kp.privateKey, sig, ...);
```

---

## ⚠️ Security Considerations

### PRNG Limitations

> ⚠️ **WARNING:** `FHE.randEuint32()` uses PRNG with public seed, **NOT** cryptographically secure VRF.
>
> For production lotteries, recommended:
>
> - Wait for official FHE-based secure VRF from ZAMA
> - Use Chainlink VRF in combination with FHE
> - Add multi-party computation for seed generation

### Reentrancy Protection

Contract is protected from reentrancy attacks via `nonReentrant` modifier in `buyTicket()` and `withdraw()` functions.

### Privacy Trade-offs

- ✅ **Private:** Ticket numbers, winning number, individual results
- ⚠️ **Public:** Number of participants, list of participant addresses, total prize pool

---

## 📚 Resources

- [ZAMA FHEVM Docs](https://docs.zama.ai/fhevm)
- [FHEVM Hardhat Plugin](https://docs.zama.ai/protocol/solidity-guides/development-guide/hardhat)
- [Relayer SDK Guide](https://docs.zama.ai/protocol/solidity-guides/development-guide/client-side/relayer)
- [FHE Operations Reference](https://docs.zama.ai/protocol/solidity-guides/reference/operations)

---

## 📄 License

BSD-3-Clause-Clear License

---

## 🤝 Support

- **Issues:** [GitHub Issues](https://github.com/zama-ai/fhevm/issues)
- **Discord:** [Zama Community](https://discord.gg/zama)
- **Docs:** [docs.zama.ai](https://docs.zama.ai)

---

**Built with 🔐 FHE by ZAMA**