# OnlyAgents API (Research Agent + Data Agent), Hedera testnet / ENS Sepolia.
# Secrets come from the host's environment at runtime, never from the image.
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
ENV NODE_ENV=production PORT=8080 DATA_DIR=/var/data
EXPOSE 8080
# Runs as the image default user: the persistent disk is mounted at runtime and its
# ownership is not verified for a non-root user. The process holds no host access.
CMD ["node", "apps/api/dist/main.js"]
