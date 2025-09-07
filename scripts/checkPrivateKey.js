const { ethers } = require("hardhat");

/**
 * 检查私钥对应地址权限的脚本
 * 这个脚本用于验证环境变量中的私钥对应的地址是否有管理员权限
 */
async function main() {
  try {
    console.log("=== 检查环境变量私钥对应的地址 ===");
    
    // 从环境变量获取私钥
    const privateKey = process.env.PRIVATE_KEY;
    if (!privateKey) {
      console.log("错误: PRIVATE_KEY 环境变量未设置");
      return;
    }
    
    console.log("PRIVATE_KEY 环境变量已设置");
    
    // 创建钱包实例
    const wallet = new ethers.Wallet(privateKey);
    console.log("私钥对应的地址:", wallet.address);
    
    // 获取 MetaNodeStake 合约实例
    const MetaNodeStake = await ethers.getContractAt("MetaNodeStake", "0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");
    
    // 定义角色哈希
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    const ADMIN_ROLE = ethers.keccak256(ethers.toUtf8Bytes("admin_role"));
    
    // 检查权限
    const hasDefaultAdmin = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, wallet.address);
    const hasAdminRole = await MetaNodeStake.hasRole(ADMIN_ROLE, wallet.address);
    
    console.log("\n=== 权限检查结果 ===");
    console.log("地址:", wallet.address);
    console.log("DEFAULT_ADMIN_ROLE:", hasDefaultAdmin);
    console.log("ADMIN_ROLE:", hasAdminRole);
    
    if (hasDefaultAdmin) {
      console.log("\n✅ 这个地址有 DEFAULT_ADMIN_ROLE 权限");
      console.log("可以使用这个地址来授予其他账户 ADMIN_ROLE 权限");
    } else {
      console.log("\n❌ 这个地址没有 DEFAULT_ADMIN_ROLE 权限");
      console.log("需要找到真正的合约部署者地址");
    }
    
    // 检查当前硬帽配置使用的账户
    const [currentSigner] = await ethers.getSigners();
    console.log("\n=== 当前硬帽配置使用的账户 ===");
    console.log("地址:", currentSigner.address);
    
    const currentHasDefaultAdmin = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, currentSigner.address);
    console.log("是否有 DEFAULT_ADMIN_ROLE:", currentHasDefaultAdmin);
    
    if (currentHasDefaultAdmin) {
      console.log("✅ 当前配置的账户有权限");
    } else {
      console.log("❌ 当前配置的账户没有权限");
      console.log("建议: 在 hardhat.config.js 中使用正确的私钥");
    }

  } catch (error) {
    console.error("执行错误:", error);
    process.exit(1);
  }
}

main();