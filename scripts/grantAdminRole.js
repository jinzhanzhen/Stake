const { ethers } = require("hardhat");

/**
 * 授予当前账户 ADMIN_ROLE 权限的脚本
 * 这个脚本用于给当前调用者账户授予管理员权限，以便能够执行需要 ADMIN_ROLE 的操作
 */
async function main() {
  try {
    // 获取部署者账户
    const [deployer] = await ethers.getSigners();
    console.log("调用者地址:", deployer.address);

    // 获取 MetaNodeStake 合约实例
    const MetaNodeStake = await ethers.getContractAt("MetaNodeStake", "0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");

    // 计算 ADMIN_ROLE 的哈希值
    const ADMIN_ROLE = ethers.keccak256(ethers.toUtf8Bytes("admin_role"));
    console.log("ADMIN_ROLE 哈希值:", ADMIN_ROLE);

    // 检查当前账户是否已经有 ADMIN_ROLE
    const hasAdminRole = await MetaNodeStake.hasRole(ADMIN_ROLE, deployer.address);
    console.log("当前账户是否有 ADMIN_ROLE:", hasAdminRole);

    if (hasAdminRole) {
      console.log("当前账户已经有 ADMIN_ROLE 权限，无需再次授予");
      return;
    }

    // 检查当前账户是否有 DEFAULT_ADMIN_ROLE 权限
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    const hasDefaultAdminRole = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    console.log("当前账户是否有 DEFAULT_ADMIN_ROLE:", hasDefaultAdminRole);

    // 如果当前账户有 DEFAULT_ADMIN_ROLE，可以直接授予 ADMIN_ROLE
    if (hasDefaultAdminRole) {
      console.log("正在授予 ADMIN_ROLE 权限...");
      const tx = await MetaNodeStake.grantRole(ADMIN_ROLE, deployer.address);
      await tx.wait();
      console.log("ADMIN_ROLE 权限授予成功!");
      console.log("交易哈希:", tx.hash);
    } else {
      console.log("错误: 当前账户没有 DEFAULT_ADMIN_ROLE 权限，无法授予 ADMIN_ROLE");
      console.log("解决方案: 请使用具有 DEFAULT_ADMIN_ROLE 权限的账户执行此脚本");
      
      // 尝试查找谁有 DEFAULT_ADMIN_ROLE（通过事件日志等方式）
      console.log("提示: 检查合约部署时的交易，找到具有 DEFAULT_ADMIN_ROLE 的地址");
    }

  } catch (error) {
    console.error("执行错误:", error);
    process.exit(1);
  }
}

main();