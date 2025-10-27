import main, { type Input, type Output } from "./main.ts";

// 创建独立的 ytHook 对象
const ytHook = {
  solver: main
};

// 默认导出
export default ytHook;
