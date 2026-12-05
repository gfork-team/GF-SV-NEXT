# GFork 统计服务：零依赖，构建阶段不跑 npm install
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8787 \
    DB_PATH=/data/stats.db

WORKDIR /app

# 只需要运行时文件；没有依赖要安装
COPY package.json ./
COPY src ./src
COPY admin ./admin

RUN addgroup -S stats \
 && adduser -S stats -G stats \
 && mkdir -p /data \
 && chown -R stats:stats /data /app

USER stats

VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/health >/dev/null || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
