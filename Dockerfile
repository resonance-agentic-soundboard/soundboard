FROM node:22-slim

# Build tools for better-sqlite3 native addon
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY server ./server
COPY index.html ./index.html
COPY css ./css
COPY js ./js

RUN mkdir -p /app/data/audio

ENV NODE_ENV=production
ENV PORT=8440
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data

EXPOSE 8440

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8440) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
