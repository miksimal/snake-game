# Build context is the repository root:
#   fly deploy . --config server/fly.toml --dockerfile server/Dockerfile
FROM node:22-bookworm-slim
WORKDIR /app
COPY server/package.json ./package.json
RUN npm install --omit=dev
COPY versions/v1/shared ./versions/v1/shared
COPY versions/v1/room ./versions/v1/room
COPY server/src ./server/src
ENV NODE_ENV=production
EXPOSE 2567
CMD ["node", "server/src/index.js"]
