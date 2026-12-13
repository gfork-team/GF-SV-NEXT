# GFork 网关镜像
#
# 目标：在 R5C（aarch64 iStoreOS，Docker Hub 不可达）上也能构建 ——
# 只用 `node:22-alpine` 基础镜像 + COPY，没有任何 RUN 安装步骤，
# 因此既不需要 npm install，也不依赖 registry。

FROM node:22-alpine

ENV NODE_ENV=production \
	PORT=8890 \
	LOG_LEVEL=info

WORKDIR /app

# 代码原样拷进去：零依赖，没有 node_modules
COPY package.json ./
COPY src ./src

# 非 root 运行（node 镜像自带 uid 1000 的 node 用户）
USER node

EXPOSE 8890

# busybox wget 在 alpine 里自带；失败即容器不健康，compose 不会把它当可用节点
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
	CMD wget -q -O /dev/null http://127.0.0.1:8890/healthz || exit 1

CMD ["node", "src/server.js"]
