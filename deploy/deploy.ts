import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  // Parse constructor arguments from environment variable
  // Default: 0.001 ETH ticket price (1000000000000000 wei)
  const defaultTicketPrice = "1000000000000000";
  const constructorArgs = process.env.CONSTRUCTOR_ARGS
    ? JSON.parse(process.env.CONSTRUCTOR_ARGS)
    : [defaultTicketPrice];

  const deployedEncryptedLottery = await deploy("EncryptedLottery", {
    from: deployer,
    args: constructorArgs,
    log: true,
  });

  console.log(`EncryptedLottery contract: `, deployedEncryptedLottery.address);
  console.log(`Ticket price: `, constructorArgs[0], "wei (", hre.ethers.formatEther(constructorArgs[0]), "ETH)");
};
export default func;
func.id = "deploy_encryptedLottery"; // id required to prevent reexecution
func.tags = ["EncryptedLottery"];
