import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { EncryptedLottery, EncryptedLottery__factory } from "../types";
import { expect } from "chai";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
  charlie: HardhatEthersSigner;
};

async function deployFixture(ticketPrice: bigint) {
  const factory = (await ethers.getContractFactory("EncryptedLottery")) as EncryptedLottery__factory;
  const lotteryContract = (await factory.deploy(ticketPrice)) as EncryptedLottery;
  const lotteryContractAddress = await lotteryContract.getAddress();

  return { lotteryContract, lotteryContractAddress };
}

describe("EncryptedLottery", function () {
  let signers: Signers;
  let lotteryContract: EncryptedLottery;
  let lotteryContractAddress: string;
  const ticketPrice = ethers.parseEther("0.001"); // 0.001 ETH

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = {
      deployer: ethSigners[0],
      alice: ethSigners[1],
      bob: ethSigners[2],
      charlie: ethSigners[3],
    };
  });

  beforeEach(async function () {
    // Check whether the tests are running against an FHEVM mock environment
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ lotteryContract, lotteryContractAddress } = await deployFixture(ticketPrice));
  });

  describe("Deployment", function () {
    it("should set the correct owner", async function () {
      expect(await lotteryContract.owner()).to.equal(signers.deployer.address);
    });

    it("should set the correct ticket price", async function () {
      expect(await lotteryContract.ticketPrice()).to.equal(ticketPrice);
    });

    it("should initialize with OPEN state", async function () {
      expect(await lotteryContract.state()).to.equal(0); // LotteryState.OPEN
      expect(await lotteryContract.getCurrentState()).to.equal("OPEN");
    });

    it("should have zero participants initially", async function () {
      expect(await lotteryContract.getParticipantCount()).to.equal(0);
    });

    it("should have correct lottery info", async function () {
      const [count, price, state, winGenerated] = await lotteryContract.getLotteryInfo();
      expect(count).to.equal(0);
      expect(price).to.equal(ticketPrice);
      expect(state).to.equal("OPEN");
      expect(winGenerated).to.equal(false);
    });
  });

  describe("Ticket Purchase", function () {
    it("should allow purchasing a ticket with correct price", async function () {
      const ticketNumber = 42;
      const encryptedTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(ticketNumber)
        .encrypt();

      const tx = await lotteryContract
        .connect(signers.alice)
        .buyTicket(encryptedTicket.handles[0], encryptedTicket.inputProof, {
          value: ticketPrice,
        });

      await expect(tx).to.emit(lotteryContract, "TicketPurchased").withArgs(signers.alice.address);

      expect(await lotteryContract.hasTicket(signers.alice.address)).to.be.true;
      expect(await lotteryContract.getParticipantCount()).to.equal(1);
    });

    it("should allow multiple users to purchase tickets", async function () {
      // Alice buys ticket
      const aliceTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(100)
        .encrypt();
      await lotteryContract
        .connect(signers.alice)
        .buyTicket(aliceTicket.handles[0], aliceTicket.inputProof, { value: ticketPrice });

      // Bob buys ticket
      const bobTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.bob.address)
        .add32(200)
        .encrypt();
      await lotteryContract
        .connect(signers.bob)
        .buyTicket(bobTicket.handles[0], bobTicket.inputProof, { value: ticketPrice });

      expect(await lotteryContract.getParticipantCount()).to.equal(2);
      expect(await lotteryContract.getParticipant(0)).to.equal(signers.alice.address);
      expect(await lotteryContract.getParticipant(1)).to.equal(signers.bob.address);
    });

    it("should revert if incorrect ticket price is sent", async function () {
      const encryptedTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(42)
        .encrypt();

      await expect(
        lotteryContract.connect(signers.alice).buyTicket(encryptedTicket.handles[0], encryptedTicket.inputProof, {
          value: ethers.parseEther("0.002"),
        }),
      ).to.be.revertedWith("incorrect ticket price");
    });

    it("should revert if user already purchased a ticket", async function () {
      const encryptedTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(42)
        .encrypt();

      await lotteryContract
        .connect(signers.alice)
        .buyTicket(encryptedTicket.handles[0], encryptedTicket.inputProof, { value: ticketPrice });

      const secondTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(99)
        .encrypt();

      await expect(
        lotteryContract
          .connect(signers.alice)
          .buyTicket(secondTicket.handles[0], secondTicket.inputProof, { value: ticketPrice }),
      ).to.be.revertedWith("already purchased ticket");
    });

    it("should retrieve encrypted ticket handle", async function () {
      const ticketNumber = 42;
      const encryptedTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(ticketNumber)
        .encrypt();

      await lotteryContract
        .connect(signers.alice)
        .buyTicket(encryptedTicket.handles[0], encryptedTicket.inputProof, { value: ticketPrice });

      const ticketHandle = await lotteryContract.connect(signers.alice).getMyTicket();
      expect(ticketHandle).to.not.equal(ethers.ZeroHash);
    });
  });

  describe("Lottery Lifecycle", function () {
    beforeEach(async function () {
      // Add participants
      const aliceTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(100)
        .encrypt();
      await lotteryContract
        .connect(signers.alice)
        .buyTicket(aliceTicket.handles[0], aliceTicket.inputProof, { value: ticketPrice });

      const bobTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.bob.address)
        .add32(200)
        .encrypt();
      await lotteryContract
        .connect(signers.bob)
        .buyTicket(bobTicket.handles[0], bobTicket.inputProof, { value: ticketPrice });
    });

    it("should allow owner to close lottery", async function () {
      const tx = await lotteryContract.connect(signers.deployer).closeLottery();
      await expect(tx).to.emit(lotteryContract, "LotteryClosed").withArgs(signers.deployer.address);

      expect(await lotteryContract.state()).to.equal(1); // LotteryState.CLOSED
      expect(await lotteryContract.getCurrentState()).to.equal("CLOSED");
    });

    it("should not allow non-owner to close lottery", async function () {
      await expect(lotteryContract.connect(signers.alice).closeLottery()).to.be.revertedWith("not owner");
    });

    it("should not allow closing empty lottery", async function () {
      const { lotteryContract: emptyLottery } = await deployFixture(ticketPrice);
      await expect(emptyLottery.connect(signers.deployer).closeLottery()).to.be.revertedWith("no participants");
    });

    it("should not allow buying tickets after closing", async function () {
      await lotteryContract.connect(signers.deployer).closeLottery();

      const charlieTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.charlie.address)
        .add32(300)
        .encrypt();

      await expect(
        lotteryContract
          .connect(signers.charlie)
          .buyTicket(charlieTicket.handles[0], charlieTicket.inputProof, { value: ticketPrice }),
      ).to.be.revertedWith("lottery not open");
    });
  });

  describe("Winning Number Generation", function () {
    beforeEach(async function () {
      // Setup: Add participants and close lottery
      const aliceTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(100)
        .encrypt();
      await lotteryContract
        .connect(signers.alice)
        .buyTicket(aliceTicket.handles[0], aliceTicket.inputProof, { value: ticketPrice });

      await lotteryContract.connect(signers.deployer).closeLottery();
    });

    it("should generate winning number after lottery is closed", async function () {
      const tx = await lotteryContract.connect(signers.deployer).generateWinningNumber();
      await expect(tx).to.emit(lotteryContract, "WinningNumberGenerated").withArgs(signers.deployer.address);

      expect(await lotteryContract.state()).to.equal(2); // LotteryState.WINNER_SELECTED
      expect(await lotteryContract.isWinningNumberGenerated()).to.be.true;
    });

    it("should not allow non-owner to generate winning number", async function () {
      await expect(lotteryContract.connect(signers.alice).generateWinningNumber()).to.be.revertedWith("not owner");
    });

    it("should not allow generating winning number twice", async function () {
      await lotteryContract.connect(signers.deployer).generateWinningNumber();
      await expect(lotteryContract.connect(signers.deployer).generateWinningNumber()).to.be.revertedWith(
        "winning number already generated",
      );
    });

    it("should retrieve winning number handle as owner", async function () {
      await lotteryContract.connect(signers.deployer).generateWinningNumber();
      const winningHandle = await lotteryContract.connect(signers.deployer).getWinningNumberHandle();
      expect(winningHandle).to.not.equal(ethers.ZeroHash);
    });
  });

  describe("Match Checking", function () {
    beforeEach(async function () {
      // Setup: Add participants, close lottery, generate winning number
      const aliceTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(100)
        .encrypt();
      await lotteryContract
        .connect(signers.alice)
        .buyTicket(aliceTicket.handles[0], aliceTicket.inputProof, { value: ticketPrice });

      const bobTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.bob.address)
        .add32(200)
        .encrypt();
      await lotteryContract
        .connect(signers.bob)
        .buyTicket(bobTicket.handles[0], bobTicket.inputProof, { value: ticketPrice });

      await lotteryContract.connect(signers.deployer).closeLottery();
      await lotteryContract.connect(signers.deployer).generateWinningNumber();
    });

    it("should allow participant to check their ticket", async function () {
      const tx = await lotteryContract.connect(signers.alice).checkMyTicket();
      await expect(tx).to.emit(lotteryContract, "MatchChecked").withArgs(signers.alice.address);

      const matchHandle = await lotteryContract.connect(signers.alice).getMyMatchResult();
      expect(matchHandle).to.not.equal(ethers.ZeroHash);
    });

    it("should not allow checking before winning number is generated", async function () {
      // Deploy new lottery
      const { lotteryContract: newLottery } = await deployFixture(ticketPrice);
      const ticket = await fhevm
        .createEncryptedInput(await newLottery.getAddress(), signers.alice.address)
        .add32(100)
        .encrypt();
      await newLottery.connect(signers.alice).buyTicket(ticket.handles[0], ticket.inputProof, { value: ticketPrice });
      await newLottery.connect(signers.deployer).closeLottery();

      await expect(newLottery.connect(signers.alice).checkMyTicket()).to.be.revertedWith("winner not selected");
    });

    it("should not allow checking ticket twice", async function () {
      await lotteryContract.connect(signers.alice).checkMyTicket();
      await expect(lotteryContract.connect(signers.alice).checkMyTicket()).to.be.revertedWith("already checked");
    });

    it("should allow owner to check specific participant's ticket", async function () {
      const tx = await lotteryContract.connect(signers.deployer).checkTicketForParticipant(signers.alice.address);
      await expect(tx).to.emit(lotteryContract, "MatchChecked").withArgs(signers.alice.address);

      const matchHandle = await lotteryContract
        .connect(signers.deployer)
        .getMatchResultForParticipant(signers.alice.address);
      expect(matchHandle).to.not.equal(ethers.ZeroHash);
    });

    it("should allow owner to check all tickets at once", async function () {
      const tx = await lotteryContract.connect(signers.deployer).checkAllTickets();
      await tx.wait();

      // Both participants should have match results
      const aliceMatch = await lotteryContract
        .connect(signers.deployer)
        .getMatchResultForParticipant(signers.alice.address);
      const bobMatch = await lotteryContract
        .connect(signers.deployer)
        .getMatchResultForParticipant(signers.bob.address);

      expect(aliceMatch).to.not.equal(ethers.ZeroHash);
      expect(bobMatch).to.not.equal(ethers.ZeroHash);
    });
  });

  describe("Winner Revelation", function () {
    beforeEach(async function () {
      // Setup full lottery cycle
      const aliceTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(100)
        .encrypt();
      await lotteryContract
        .connect(signers.alice)
        .buyTicket(aliceTicket.handles[0], aliceTicket.inputProof, { value: ticketPrice });

      await lotteryContract.connect(signers.deployer).closeLottery();
      await lotteryContract.connect(signers.deployer).generateWinningNumber();
      await lotteryContract.connect(signers.alice).checkMyTicket();
    });

    it("should allow owner to publish match result", async function () {
      const tx = await lotteryContract.connect(signers.deployer).publishMatchResult(signers.alice.address);
      await expect(tx).to.emit(lotteryContract, "WinnerRevealed").withArgs(signers.alice.address);
    });

    it("should allow owner to publish winning number", async function () {
      await expect(lotteryContract.connect(signers.deployer).publishWinningNumber()).to.not.be.reverted;
    });

    it("should allow owner to grant access to match result", async function () {
      await expect(
        lotteryContract.connect(signers.deployer).grantAccessToMatchResult(signers.alice.address, signers.bob.address),
      ).to.not.be.reverted;
    });
  });

  describe("Withdrawal and Reset", function () {
    beforeEach(async function () {
      // Add participants and complete lottery
      const aliceTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.alice.address)
        .add32(100)
        .encrypt();
      await lotteryContract
        .connect(signers.alice)
        .buyTicket(aliceTicket.handles[0], aliceTicket.inputProof, { value: ticketPrice });

      const bobTicket = await fhevm
        .createEncryptedInput(lotteryContractAddress, signers.bob.address)
        .add32(200)
        .encrypt();
      await lotteryContract
        .connect(signers.bob)
        .buyTicket(bobTicket.handles[0], bobTicket.inputProof, { value: ticketPrice });

      await lotteryContract.connect(signers.deployer).closeLottery();
      await lotteryContract.connect(signers.deployer).generateWinningNumber();
    });

    it("should allow owner to withdraw funds", async function () {
      const balanceBefore = await ethers.provider.getBalance(signers.deployer.address);
      const contractBalance = ticketPrice * 2n; // 2 tickets

      const tx = await lotteryContract.connect(signers.deployer).withdraw();
      const receipt = await tx.wait();
      const gasCost = receipt!.gasUsed * receipt!.gasPrice;

      const balanceAfter = await ethers.provider.getBalance(signers.deployer.address);
      expect(balanceAfter).to.equal(balanceBefore + contractBalance - gasCost);
    });

    it("should not allow non-owner to withdraw", async function () {
      await expect(lotteryContract.connect(signers.alice).withdraw()).to.be.revertedWith("not owner");
    });

    it("should allow owner to reset lottery after completion", async function () {
      const tx = await lotteryContract.connect(signers.deployer).resetLottery();
      await expect(tx).to.emit(lotteryContract, "LotteryReset").withArgs(signers.deployer.address);

      expect(await lotteryContract.state()).to.equal(0); // LotteryState.OPEN
      expect(await lotteryContract.getParticipantCount()).to.equal(0);
      expect(await lotteryContract.isWinningNumberGenerated()).to.be.false;
    });

    it("should not allow resetting before lottery is completed", async function () {
      // New lottery in OPEN state
      const { lotteryContract: newLottery } = await deployFixture(ticketPrice);
      await expect(newLottery.connect(signers.deployer).resetLottery()).to.be.revertedWith("lottery must be completed");
    });

    it("should allow updating ticket price in fresh lottery", async function () {
      const { lotteryContract: newLottery } = await deployFixture(ticketPrice);
      const newPrice = ethers.parseEther("0.002");

      await expect(newLottery.connect(signers.deployer).updateTicketPrice(newPrice)).to.not.be.reverted;
      expect(await newLottery.ticketPrice()).to.equal(newPrice);
    });

    it("should not allow updating ticket price with participants", async function () {
      await expect(
        lotteryContract.connect(signers.deployer).updateTicketPrice(ethers.parseEther("0.002")),
      ).to.be.revertedWith("cannot change price with participants");
    });
  });

  describe("Access Control", function () {
    it("should allow owner to transfer ownership", async function () {
      await lotteryContract.connect(signers.deployer).transferOwnership(signers.alice.address);
      expect(await lotteryContract.owner()).to.equal(signers.alice.address);
    });

    it("should not allow transferring ownership to zero address", async function () {
      await expect(lotteryContract.connect(signers.deployer).transferOwnership(ethers.ZeroAddress)).to.be.revertedWith(
        "zero owner",
      );
    });

    it("should not allow non-owner to transfer ownership", async function () {
      await expect(lotteryContract.connect(signers.alice).transferOwnership(signers.bob.address)).to.be.revertedWith(
        "not owner",
      );
    });
  });
});
