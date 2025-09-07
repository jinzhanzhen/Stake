const { ethers } = require("hardhat");

async function main() {
  try {
    // 获取部署者账户
    const [deployer] = await ethers.getSigners();
    console.log("调用者地址:", deployer.address);

    const MetaNodeStake = await ethers.getContractAt("MetaNodeStake", "0xDFa02cd85B354F277FD3189D947C4A2BB6924142");

    // 检查调用者是否有 ADMIN_ROLE 权限
    const ADMIN_ROLE = ethers.keccak256(ethers.toUtf8Bytes("admin_role"));
    const hasAdminRole = await MetaNodeStake.hasRole(ADMIN_ROLE, deployer.address);
    console.log("调用者是否有 ADMIN_ROLE:", hasAdminRole);

    if (!hasAdminRole) {
      console.log("错误: 调用者没有 ADMIN_ROLE 权限，无法添加质押池");
      console.log("解决方案: 请使用具有 ADMIN_ROLE 权限的账户执行此脚本");
      return;
    }

    // 调用 addPool 方法，参数顺序：stTokenAddress, poolWeight, minDepositAmount, unstakeLockedBlocks, withUpdate
    console.log("正在添加质押池...");
    // const tx = await MetaNodeStake.addPool(ethers.constants.AddressZero, 500, 100, 20, true);
    const tx = await MetaNodeStake.addPool(ethers.ZeroAddress, 500, 100, 20, true);
    
    // 等待交易确认
    const receipt = await tx.wait();
    console.log("交易哈希:", tx.hash);
    console.log("交易确认:", receipt.status === 1 ? "成功" : "失败");
    
    if (receipt.status === 1) {
      console.log("质押池添加成功!");
    }
  } catch (error) {
    console.error("执行错误:", error);
    
    // 如果是权限错误，提示需要 ADMIN_ROLE
    if (error.message && error.message.includes("access control")) {
      console.log("\n错误原因: 调用者没有 ADMIN_ROLE 权限");
      console.log("解决方案: 请确保使用具有 ADMIN_ROLE 的账户调用此方法");
    }
    
    process.exit(1);
  }
}

main();