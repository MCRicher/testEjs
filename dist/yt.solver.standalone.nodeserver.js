import http from "http";
import { URL } from "url";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createContext, runInContext } from "vm";

// 加载 standalone.js 文件
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const standaloneJsPath = join(__dirname, "yt.solver.standalone.js");
const standaloneCode = readFileSync(standaloneJsPath, "utf-8");

// 创建 VM 上下文，包含所有必要的全局对象
const sandbox = {
  console,
  require: (id) => {
    if (id === "node:crypto") {
      return require("crypto");
    }
    return require(id);
  },
  global: globalThis,
  Buffer,
  Uint32Array,
  Uint8Array,
  Function,
  Object,
  Array,
  String,
  Number,
  Error,
  TypeError,
  ReferenceError,
  SyntaxError,
  RangeError,
  parseInt,
  parseFloat,
  Math,
  JSON,
  Date,
  RegExp,
  Map,
  Set,
  WeakMap,
  WeakSet,
  Promise,
  Symbol,
  Reflect,
  Proxy,
  ytHook: undefined, // 预留变量，用于接收结果
};

const context = createContext(sandbox);

// 执行 standalone.js 代码
runInContext(standaloneCode, context);

// 从上下文中获取 ytHook
const ytHook = sandbox.ytHook;

if (!ytHook || !ytHook.solver) {
  throw new Error("Failed to load ytHook from standalone.js");
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 8001;

// 下载 URL 内容的函数
async function fetchUrl(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  return await response.text();
}

// 读取请求体的辅助函数
async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString("utf-8");
  return JSON.parse(body);
}

// 发送 JSON 响应的辅助函数
function sendJsonResponse(res, statusCode, data) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

// 发送错误响应的辅助函数
function sendErrorResponse(res, statusCode, error) {
  sendJsonResponse(res, statusCode, {
    error: error instanceof Error ? error.message : String(error),
  });
}

/**
 * 处理 /decrypt_signature 接口
 * @param {Object} payload - 请求体
 * @param {http.ServerResponse} res - HTTP 响应对象
 */
async function handleDecryptSignature(payload, res) {
  try {
    // 验证必需字段
    if (!payload.encrypted_signature && !payload.n_param) {
      sendErrorResponse(res, 400, "At least one of encrypted_signature or n_param is required");
      return;
    }

    // 获取 player 代码
    let playerCode;
    if (payload.player_code) {
      playerCode = payload.player_code;
    } else if (payload.player_url) {
      playerCode = await fetchUrl(payload.player_url);
    } else {
      sendErrorResponse(res, 400, "Either player_code or player_url is required");
      return;
    }

    // 构建 requests 数组
    const requests = [];
    
    if (payload.n_param) {
      requests.push({
        type: "n",
        challenges: [payload.n_param],
      });
    }
    
    if (payload.encrypted_signature) {
      requests.push({
        type: "sig",
        challenges: [payload.encrypted_signature],
      });
    }

    // 调用 ytHook.solver
    const result = ytHook.solver({
      type: "player",
      player: playerCode,
      output_preprocessed: false,
      requests: requests,
    });

    // 处理结果
    if (result.type === "error") {
      sendErrorResponse(res, 500, result.error);
      return;
    }

    // 提取解密结果
    const responseData = {
      decrypted_signature: "",
      decrypted_n_sig: "",
    };

    for (let i = 0; i < result.responses.length; i++) {
      const resp = result.responses[i];
      if (resp.type === "error") {
        sendErrorResponse(res, 500, resp.error);
        return;
      }

      // 根据请求类型提取结果
      const request = requests[i];
      
      if (request.type === "sig") {
        const challenge = request.challenges[0];
        responseData.decrypted_signature = resp.data[challenge] || "";
      } else if (request.type === "n") {
        const challenge = request.challenges[0];
        responseData.decrypted_n_sig = resp.data[challenge] || "";
      }
    }

    // 返回成功响应
    sendJsonResponse(res, 200, responseData);
  } catch (error) {
    console.error("Error in handleDecryptSignature:", error);
    sendErrorResponse(res, 500, error);
  }
}

// 路由映射：路径 -> 处理函数
const routes = {
  "/decrypt_signature": handleDecryptSignature,
  // 后续可以在这里添加更多路由，例如：
  // "/other_endpoint": handleOtherEndpoint,
};

// 处理 HTTP 请求
async function handleRequest(req, res) {
  // 设置 CORS 头
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  // 处理 OPTIONS 请求
  if (req.method === "OPTIONS") {
    res.writeHead(200);
    res.end();
    return;
  }

  // 只处理 POST 请求
  if (req.method !== "POST") {
    sendErrorResponse(res, 405, "Method not allowed");
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  const pathname = url.pathname;

  // 查找路由处理函数
  const handler = routes[pathname];
  if (!handler) {
    sendErrorResponse(res, 404, "Not found");
    return;
  }

  try {
    // 读取请求体
    const payload = await readRequestBody(req);
    // 调用对应的处理函数
    await handler(payload, res);
  } catch (error) {
    console.error("Error processing request:", error);
    sendErrorResponse(res, 500, error);
  }
}

// 创建 HTTP 服务器
const server = http.createServer(handleRequest);

// 启动服务器
server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
  console.log(`POST requests should be sent to http://localhost:${PORT}/decrypt_signature`);
});

// 优雅关闭
process.on("SIGTERM", () => {
  console.log("SIGTERM signal received: closing HTTP server");
  server.close(() => {
    console.log("HTTP server closed");
  });
});

process.on("SIGINT", () => {
  console.log("SIGINT signal received: closing HTTP server");
  server.close(() => {
    console.log("HTTP server closed");
  });
});

